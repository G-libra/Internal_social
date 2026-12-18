import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit,
  SubscribeMessage, WebSocketGateway, WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { getEnv } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from './access.service';
import { PresenceService } from './presence.service';
import { RealtimeService } from './realtime.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Events (client -> server): typing:start, typing:stop {conversationId}, presence:ping
 * Events (server -> client): message:new, message:seen, typing:update, presence:update, notification:new
 * Auth: Socket.IO handshake `auth: { token: <access token> }`. Each user joins room `user:<id>`.
 */
@WebSocketGateway({ path: '/socket.io' })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(RealtimeGateway.name);
  private lastTyping = new WeakMap<Socket, number>();

  constructor(
    private readonly jwt: JwtService,
    private readonly access: AccessService,
    private readonly presence: PresenceService,
    private readonly rt: RealtimeService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Server): void { this.rt.server = server; }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = (client.handshake.auth as { token?: string } | undefined)?.token;
      if (!token) throw new Error('missing token');
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, { secret: getEnv().jwtSecret });
      const user = await this.access.loadUser(payload.sub);
      if (!user || user.status !== 'ACTIVE') throw new Error('inactive user');
      client.data.userId = user.id;
      await client.join(`user:${user.id}`);
      await this.presence.touch(user.id);
      this.server.emit('presence:update', { userId: user.id, online: true });
    } catch (e) {
      this.logger.warn(`socket rejected: ${(e as Error).message}`);
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const userId = client.data?.userId as string | undefined;
    if (!userId) return;
    const remaining = await this.server.in(`user:${userId}`).fetchSockets();
    if (remaining.length === 0) {
      await this.presence.clear(userId);
      this.server.emit('presence:update', { userId, online: false });
    }
  }

  @SubscribeMessage('presence:ping')
  async ping(@ConnectedSocket() client: Socket): Promise<void> {
    if (client.data?.userId) await this.presence.touch(client.data.userId as string);
  }

  @SubscribeMessage('typing:start')
  typingStart(@ConnectedSocket() c: Socket, @MessageBody() b: { conversationId?: string }) { return this.typing(c, b, true); }

  @SubscribeMessage('typing:stop')
  typingStop(@ConnectedSocket() c: Socket, @MessageBody() b: { conversationId?: string }) { return this.typing(c, b, false); }

  private async typing(client: Socket, body: { conversationId?: string }, typing: boolean): Promise<void> {
    const userId = client.data?.userId as string | undefined;
    if (!userId || !body?.conversationId || !UUID.test(body.conversationId)) return;
    const now = Date.now();
    if (typing && now - (this.lastTyping.get(client) ?? 0) < 500) return; // per-socket flood guard
    this.lastTyping.set(client, now);
    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId: body.conversationId, leftAt: null }, select: { userId: true },
    });
    if (!members.some((m) => m.userId === userId)) return; // not a member: ignore silently
    this.rt.emitToUsers(members.map((m) => m.userId).filter((id) => id !== userId), 'typing:update', {
      conversationId: body.conversationId, userId, typing,
    });
  }
}
