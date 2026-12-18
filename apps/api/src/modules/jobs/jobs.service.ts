import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../database/prisma.service';
import { NewsService } from '../news/news.service';

/** Locks are transaction-scoped advisory locks, so only one API instance runs a given job at a time. */
const LOCK = { news: 41001, counters: 41002, tokens: 41003 } as const;

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);
  constructor(private readonly prisma: PrismaService, private readonly news: NewsService) {}

  private async exclusive(name: string, key: number, fn: () => Promise<unknown>): Promise<void> {
    if (process.env.DISABLE_JOBS === '1') return;
    try {
      await this.prisma.$transaction(async (tx) => {
        const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(${key}) AS ok`;
        if (ok) await fn();
      }, { timeout: 120_000 });
    } catch (e) {
      this.logger.error(`job ${name} failed: ${(e as Error).message}`);
    }
  }

  @Cron('* * * * *')
  publishScheduledNews() {
    return this.exclusive('publishScheduledNews', LOCK.news, async () => {
      const n = await this.news.publishDue();
      if (n) this.logger.log(`published ${n} scheduled news item(s)`);
    });
  }

  @Cron('0 3 * * *')
  reconcileCounters() {
    return this.exclusive('reconcileCounters', LOCK.counters, async () => {
      const [{ fixed }] = await this.prisma.$queryRaw<{ fixed: bigint }[]>`SELECT reconcile_counters() AS fixed`;
      this.logger.log(`reconcile_counters corrected ${fixed} row(s)`);
    });
  }

  @Cron('0 * * * *')
  cleanupTokens() {
    return this.exclusive('cleanupTokens', LOCK.tokens, async () => {
      const cutoff = new Date(Date.now() - 30 * 86_400_000);
      const [a, b] = await Promise.all([
        this.prisma.refreshToken.deleteMany({ where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] } }),
        this.prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: cutoff } } }),
      ]);
      if (a.count + b.count) this.logger.log(`removed ${a.count} refresh and ${b.count} reset tokens`);
    });
  }
}
