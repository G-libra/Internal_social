import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SettingsService {
  private cache = new Map<string, { exp: number; value: unknown }>();
  constructor(private readonly prisma: PrismaService) {}

  async get<T>(key: string, fallback: T): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && hit.exp > Date.now()) return hit.value as T;
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    const value = (row ? row.value : fallback) as T;
    this.cache.set(key, { exp: Date.now() + 60_000, value });
    return value;
  }

  all() { return this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } }); }

  async set(key: string, value: Prisma.InputJsonValue, userId: string): Promise<void> {
    await this.prisma.systemSetting.update({ where: { key }, data: { value, updatedById: userId } });
    this.cache.delete(key);
  }
}
