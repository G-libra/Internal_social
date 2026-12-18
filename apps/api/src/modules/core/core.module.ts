import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from './access.service';
import { AuditService } from './audit.service';
import { MailService } from './mail.service';
import { NotificationsService } from './notifications.service';
import { PresenceService } from './presence.service';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimeService } from './realtime.service';
import { RedisService } from './redis.service';
import { SettingsService } from './settings.service';
import { StorageService } from './storage.service';
import { UploadsService } from './uploads.service';

const providers = [
  PrismaService, RedisService, SettingsService, AccessService, AuditService, StorageService, MailService,
  PresenceService, RealtimeService, RealtimeGateway, NotificationsService, UploadsService,
];

/** Cross-cutting infrastructure shared by every feature module. */
@Global()
@Module({ imports: [JwtModule.register({})], providers, exports: [...providers, JwtModule] })
export class CoreModule {}
