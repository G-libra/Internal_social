import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { API, createTestApp } from './helpers';

// Own file => own app instance => own in-memory throttle counters, so other specs cannot interfere.
let app: INestApplication;
let prisma: PrismaClient;
beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

describe('Rate limiting', () => {
  it('throttles brute-force login attempts (10 per minute per IP) with the standard error body', async () => {
    const statuses: number[] = [];
    let last: request.Response | undefined;
    for (let i = 0; i < 12; i++) {
      last = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ email: `nobody${i}@test.local`, password: 'Wrong1234Pass' });
      statuses.push(last.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
    expect(last?.body).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
  });

  it('throttles password-reset requests (5 per minute)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await request(app.getHttpServer()).post(`${API}/auth/forgot-password`).send({ email: 'ghost@test.local' })).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(5)).toEqual([429, 429]);
  });
});
