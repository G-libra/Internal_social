import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.factory';
import { RedisIoAdapter } from './common/redis-io.adapter';
import { JsonLogger } from './common/logger';
import { getEnv } from './config/env';

// Prisma returns BigInt for sizes/ids; JSON.stringify cannot serialise it natively.
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function (this: bigint) { return this.toString(); };

async function bootstrap(): Promise<void> {
  const env = getEnv(); // fail fast on bad configuration
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(new JsonLogger());
  configureApp(app);

  const io = new RedisIoAdapter(app);
  if (env.redisUrl) io.connectToRedis(env.redisUrl);
  app.useWebSocketAdapter(io);

  if (!env.isProd || process.env.ENABLE_SWAGGER === '1') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Internal Social Network API').setVersion('1.0').addBearerAuth().build());
    SwaggerModule.setup('api/docs', app, doc);
  }
  app.enableShutdownHooks();
  await app.listen(env.port, '0.0.0.0');
}

bootstrap().catch((err) => {
  process.stderr.write(`${JSON.stringify({ level: 'fatal', message: String(err?.stack ?? err) })}\n`);
  process.exit(1);
});
