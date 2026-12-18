import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PERMISSIONS, ROLES, ROLE_PERMISSIONS } from '../../prisma/seed/permissions';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.factory';
import { getEnv } from '../../src/config/env';
import { StorageService } from '../../src/modules/core/storage.service';

export const PASSWORD = 'Test1234Pass';
export const API = '/api/v1';

/** In-memory replacement for S3/MinIO so e2e tests need only PostgreSQL. */
export class FakeStorage {
  files = new Map<string, { size: number; contentType: string; metadata: Record<string, string> }>();
  async put(key: string, body: Buffer, contentType: string, metadata: Record<string, string> = {}) { this.files.set(key, { size: body.length, contentType, metadata }); }
  async head(key: string) { return this.files.get(key) ?? null; }
  async remove(key: string) { this.files.delete(key); }
  async sign(key?: string | null) { return key ? `https://files.test/${key}` : null; }
  async brief(u: { id: string; fullName: string; position: string | null; avatarKey: string | null }) {
    return { id: u.id, fullName: u.fullName, position: u.position, avatarUrl: await this.sign(u.avatarKey) };
  }
}

export async function createTestApp(): Promise<{ app: INestApplication; prisma: PrismaClient }> {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(StorageService).useClass(FakeStorage).compile();
  const app = mod.createNestApplication();
  configureApp(app);
  await app.init();
  const prisma = new PrismaClient();
  await ensureRbac(prisma);
  return { app, prisma };
}

/** Idempotent: roles, permissions and the default matrix (same source as the real seed). */
export async function ensureRbac(prisma: PrismaClient): Promise<void> {
  await prisma.role.createMany({ data: ROLES.map((r) => ({ code: r.code, name: r.name, description: r.description, isSystem: true })), skipDuplicates: true });
  await prisma.permission.createMany({ data: PERMISSIONS.map((p) => ({ code: p.code, module: p.module, description: p.description })), skipDuplicates: true });
  const [roles, perms] = await Promise.all([prisma.role.findMany(), prisma.permission.findMany()]);
  const rid = new Map(roles.map((r) => [r.code, r.id]));
  const pid = new Map(perms.map((p) => [p.code, p.id]));
  const rows = ROLES.flatMap((r) =>
    Object.entries(ROLE_PERMISSIONS[r.code]).map(([code, scope]) => ({ roleId: rid.get(r.code)!, permissionId: pid.get(code)!, scope })),
  );
  await prisma.rolePermission.createMany({ data: rows, skipDuplicates: true });
}

let passwordHash: string | undefined;
export async function makeUser(
  prisma: PrismaClient,
  opts: { roles?: string[]; departmentId?: string | null; status?: 'ACTIVE' | 'PENDING' | 'INACTIVE'; name?: string } = {},
) {
  passwordHash ??= await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const tag = randomUUID().slice(0, 8);
  const roles = await prisma.role.findMany({ where: { code: { in: ['EMPLOYEE', ...(opts.roles ?? [])] } } });
  return prisma.user.create({
    data: {
      employeeId: `E2E-${tag}`, email: `e2e-${tag}@test.local`, fullName: opts.name ?? `Người Dùng ${tag}`, passwordHash,
      departmentId: opts.departmentId ?? null, status: opts.status ?? 'ACTIVE',
      roles: { create: [...new Set(roles.map((r) => r.id))].map((roleId) => ({ roleId })) },
    },
  });
}

export async function makeDepartment(prisma: PrismaClient) {
  const tag = randomUUID().slice(0, 6).toUpperCase();
  return prisma.department.create({ data: { code: `T${tag}`, name: `Phòng test ${tag}` } });
}

/** Skip the (rate-limited) login endpoint: mint a valid access token directly. */
export async function tokenFor(app: INestApplication, userId: string): Promise<string> {
  return app.get(JwtService).signAsync({ sub: userId }, { secret: getEnv().jwtSecret, expiresIn: 900 });
}

export function api(app: INestApplication, token?: string) {
  const server = app.getHttpServer();
  const wrap = (m: 'get' | 'post' | 'put' | 'patch' | 'delete') => (path: string) => {
    const r = request(server)[m](`${API}${path}`);
    return token ? r.set('Authorization', `Bearer ${token}`) : r;
  };
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), patch: wrap('patch'), del: wrap('delete') };
}

export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
