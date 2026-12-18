import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

/** Thin facade so domain services can push events without depending on the gateway. */
@Injectable()
export class RealtimeService {
  server?: Server;
  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }
  emitToUsers(userIds: string[], event: string, payload: unknown): void {
    for (const id of new Set(userIds)) this.emitToUser(id, event, payload);
  }
  broadcast(event: string, payload: unknown): void { this.server?.emit(event, payload); }
}
