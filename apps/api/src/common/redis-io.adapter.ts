import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import type { ServerOptions } from 'socket.io';
import { getEnv } from '../config/env';

/** Socket.IO adapter: CORS from config + Redis pub/sub so events reach users connected to other instances. */
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor?: ReturnType<typeof createAdapter>;

  connectToRedis(url: string): void {
    const pub = new Redis(url);
    const sub = pub.duplicate();
    this.adapterConstructor = createAdapter(pub, sub);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, { ...options, cors: { origin: getEnv().corsOrigins, credentials: true } });
    if (this.adapterConstructor) server.adapter(this.adapterConstructor);
    return server;
  }
}
