import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { RealtimeService } from './realtime.service';
import { StorageService, USER_BRIEF_SELECT } from './storage.service';

export interface NotifyInput {
  recipientId: string;
  actorId?: string | null;
  type: NotificationType;
  targetType?: string;
  targetId?: string;
  data?: Prisma.InputJsonValue;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly rt: RealtimeService,
    private readonly storage: StorageService,
  ) {}

  /** Persist + push. Never throws: a failed notification must not fail the business operation. */
  async notify(input: NotifyInput): Promise<void> {
    if (input.actorId && input.actorId === input.recipientId) return;
    try {
      const n = await this.prisma.notification.create({
        data: {
          recipientId: input.recipientId, actorId: input.actorId ?? null, type: input.type,
          targetType: input.targetType ?? null, targetId: input.targetId ?? null, data: input.data ?? {},
        },
        include: { actor: { select: USER_BRIEF_SELECT } },
      });
      const unreadCount = await this.prisma.notification.count({ where: { recipientId: input.recipientId, readAt: null } });
      this.rt.emitToUser(input.recipientId, 'notification:new', { notification: await this.view(n), unreadCount });
    } catch (e) {
      this.logger.error(`notify failed (${input.type}): ${(e as Error).message}`);
    }
  }

  async notifyMany(inputs: NotifyInput[]): Promise<void> {
    for (const i of inputs) await this.notify(i);
  }

  async view(n: {
    id: string; type: NotificationType; targetType: string | null; targetId: string | null;
    data: Prisma.JsonValue; readAt: Date | null; createdAt: Date;
    actor: { id: string; fullName: string; position: string | null; avatarKey: string | null } | null;
  }) {
    return {
      id: n.id, type: n.type, targetType: n.targetType, targetId: n.targetId, data: n.data,
      readAt: n.readAt, createdAt: n.createdAt, actor: n.actor ? await this.storage.brief(n.actor) : null,
    };
  }

  async list(userId: string, opts: { cursor?: string; limit: number; unread?: boolean }) {
    const rows = await this.prisma.notification.findMany({
      where: { recipientId: userId, ...(opts.unread ? { readAt: null } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { actor: { select: USER_BRIEF_SELECT } },
      take: opts.limit + 1, ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > opts.limit;
    const items = hasMore ? rows.slice(0, opts.limit) : rows;
    return {
      items: await Promise.all(items.map((n) => this.view(n))),
      pageInfo: { nextCursor: hasMore ? items[items.length - 1].id : null, hasMore },
    };
  }

  async unreadCount(userId: string): Promise<{ unreadCount: number }> {
    return { unreadCount: await this.prisma.notification.count({ where: { recipientId: userId, readAt: null } }) };
  }

  /** Scoped by recipient: a user can never mark someone else's notification. */
  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({ where: { id, recipientId: userId, readAt: null }, data: { readAt: new Date() } });
    return this.unreadCount(userId);
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { recipientId: userId, readAt: null }, data: { readAt: new Date() } });
    return { unreadCount: 0 };
  }
}
