import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

const TTL_SEC = 90;

@Injectable()
export class PresenceService {
  private mem = new Map<string, number>();
  constructor(private readonly redis: RedisService) {}

  async touch(userId: string): Promise<void> {
    if (this.redis.client) await this.redis.client.set(`presence:u:${userId}`, '1', 'EX', TTL_SEC);
    else this.mem.set(userId, Date.now() + TTL_SEC * 1000);
  }

  async clear(userId: string): Promise<void> {
    if (this.redis.client) await this.redis.client.del(`presence:u:${userId}`);
    else this.mem.delete(userId);
  }

  async onlineIds(limit = 200): Promise<string[]> {
    if (!this.redis.client) {
      const now = Date.now();
      return [...this.mem].filter(([, exp]) => exp > now).map(([id]) => id).slice(0, limit);
    }
    const ids: string[] = [];
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.client.scan(cursor, 'MATCH', 'presence:u:*', 'COUNT', 200);
      cursor = next;
      for (const k of keys) ids.push(k.slice('presence:u:'.length));
    } while (cursor !== '0' && ids.length < limit);
    return ids.slice(0, limit);
  }
}
