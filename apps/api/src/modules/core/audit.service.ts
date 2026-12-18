import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { currentContext } from '../../common/context';
import { PrismaService } from '../../database/prisma.service';

export interface AuditEvent {
  userId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Prisma.InputJsonValue;
}

const IPV4_MAPPED = /^::ffff:/i;

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Append an audit record. Failures are logged (not thrown) so an audit outage cannot take the whole API
   * down; the error log is monitored/alerted. Switch to throwing if your compliance regime requires fail-closed.
   */
  async log(e: AuditEvent): Promise<void> {
    const ctx = currentContext();
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: e.userId ?? null,
          action: e.action,
          targetType: e.targetType ?? null,
          targetId: e.targetId ?? null,
          ip: ctx?.ip ? ctx.ip.replace(IPV4_MAPPED, '') : null,
          userAgent: ctx?.userAgent ?? null,
          requestId: ctx?.requestId ?? null,
          metadata: e.metadata ?? {},
        },
      });
    } catch (err) {
      this.logger.error(`AUDIT WRITE FAILED action=${e.action}: ${(err as Error).message}`);
    }
  }
}
