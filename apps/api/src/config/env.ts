export interface AppEnv {
  nodeEnv: string;
  isProd: boolean;
  port: number;
  redisUrl: string | null;
  jwtSecret: string;
  refreshSecret: string;
  appUrl: string;
  corsOrigins: string[];
  trustProxy: number;
  maxUploadMb: number;
  captchaSecret: string | null;
  storage: { endpoint: string; publicEndpoint: string; region: string; accessKey: string; secretKey: string; bucket: string };
  smtp: { host: string; port: number; user: string | null; password: string | null; from: string } | null;
}

let cached: AppEnv | undefined;

/** Validates and returns the environment. Throws at startup on missing/weak configuration. */
export function getEnv(): AppEnv {
  if (cached) return cached;
  const e = process.env;
  const must = (k: string): string => {
    const v = e[k];
    if (!v) throw new Error(`Missing required environment variable ${k}`);
    return v;
  };
  const nodeEnv = e.NODE_ENV ?? 'development';
  const jwtSecret = must('JWT_SECRET');
  const refreshSecret = must('JWT_REFRESH_SECRET');
  if (jwtSecret.length < 32 || refreshSecret.length < 32) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be at least 32 characters');
  }
  if (jwtSecret === refreshSecret) throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must differ');
  if (nodeEnv === 'production' && /change.?me/i.test(jwtSecret + refreshSecret)) {
    throw new Error('Refusing to start in production with placeholder secrets');
  }
  const appUrl = e.APP_URL ?? 'http://localhost:3000';
  const storageEndpoint = e.STORAGE_ENDPOINT ?? 'http://localhost:9000';
  cached = {
    nodeEnv,
    isProd: nodeEnv === 'production',
    port: Number(e.PORT ?? 4000),
    redisUrl: e.REDIS_URL || null,
    jwtSecret,
    refreshSecret,
    appUrl,
    corsOrigins: (e.CORS_ORIGINS ?? appUrl).split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: Number(e.TRUST_PROXY ?? 0),
    maxUploadMb: Number(e.MAX_UPLOAD_MB ?? 50),
    captchaSecret: e.CAPTCHA_SECRET || null,
    storage: {
      endpoint: storageEndpoint,
      publicEndpoint: e.STORAGE_PUBLIC_ENDPOINT ?? storageEndpoint,
      region: e.STORAGE_REGION ?? 'us-east-1',
      accessKey: must('STORAGE_ACCESS_KEY'),
      secretKey: must('STORAGE_SECRET_KEY'),
      bucket: e.STORAGE_BUCKET ?? 'internal-social',
    },
    smtp: e.SMTP_HOST
      ? {
          host: e.SMTP_HOST,
          port: Number(e.SMTP_PORT ?? 587),
          user: e.SMTP_USER || null,
          password: e.SMTP_PASSWORD || null,
          from: e.SMTP_FROM ?? 'no-reply@company.local',
        }
      : null,
  };
  return cached;
}
