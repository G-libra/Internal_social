import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../core/redis.service';

@ApiTags('health') @Controller('health') @SkipThrottle()
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}

  /** Liveness + dependency readiness for Docker/Kubernetes probes. */
  @Public() @Get()
  async check() {
    const checks: Record<string, 'up' | 'down' | 'disabled'> = { database: 'down', redis: this.redis.client ? 'down' : 'disabled' };
    try { await this.prisma.$queryRaw`SELECT 1`; checks.database = 'up'; } catch { /* reported below */ }
    if (this.redis.client) { try { await this.redis.client.ping(); checks.redis = 'up'; } catch { /* reported below */ } }
    if (Object.values(checks).includes('down')) throw new ServiceUnavailableException({ code: 'UNHEALTHY', message: 'Dependency down', details: [checks] });
    return { status: 'ok', checks, uptimeSec: Math.round(process.uptime()) };
  }
}
