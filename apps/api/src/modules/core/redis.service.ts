import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { getEnv } from '../../config/env';

/** Optional Redis connection. When REDIS_URL is unset the app falls back to in-memory (single instance only). */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis | null;
  private readonly logger = new Logger(RedisService.name);

  constructor() {
    const url = getEnv().redisUrl;
    this.client = url ? new Redis(url, { maxRetriesPerRequest: 2 }) : null;
    this.client?.on('error', (e) => this.logger.error(`Redis error: ${e.message}`));
    if (!this.client) this.logger.warn('REDIS_URL not set: presence and Socket.IO run in single-instance mode');
  }

  async onModuleDestroy(): Promise<void> { await this.client?.quit().catch(() => undefined); }
}
