import 'reflect-metadata';

// Deterministic, non-secret defaults so tests never depend on a developer's .env.
process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-jwt-secret-test-jwt-secret-0123456789';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret-test-refresh-0123456789';
process.env.STORAGE_ACCESS_KEY = process.env.STORAGE_ACCESS_KEY ?? 'test-access';
process.env.STORAGE_SECRET_KEY = process.env.STORAGE_SECRET_KEY ?? 'test-secret';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? 'http://localhost:3000';
process.env.APP_URL = process.env.APP_URL ?? 'http://localhost:3000';
process.env.DISABLE_JOBS = '1';
process.env.RATE_LIMIT_PER_MIN = process.env.RATE_LIMIT_PER_MIN ?? '100000'; // route-level limits (login etc.) still apply
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function (this: bigint) { return this.toString(); };
