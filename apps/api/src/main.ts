import './load-env';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'path';
import { AppModule } from './app.module';
import { configuredCorsOrigins, corsOriginAllowed } from './common/config/cors';
import { getJwtSecret } from './common/config/jwt-secret';

async function bootstrap() {
  getJwtSecret();
  const corsOrigins = configuredCorsOrigins();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.enableCors({
    origin: (origin, callback) => callback(null, corsOriginAllowed(origin, corsOrigins)),
    credentials: false,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-organization-id'],
  });
  const uploadDirectory = process.env.ASSET_UPLOAD_DIR ?? 'tmp/uploads';
  app.useStaticAssets(resolve(uploadDirectory), {
    prefix: '/uploads/',
    setHeaders: (res) => {
      const origin = res.req.headers.origin;
      if (origin && corsOrigins.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  });

  app.setGlobalPrefix('api');
  // whitelist strips unknown fields; do not forbidNonWhitelisted globally —
  // player clients (older APKs, PoP batches) send optional/telemetry fields and
  // route-level pipes already opt into lenient validation.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  const port = Number(process.env.ORION_LISTEN_PORT ?? process.env.PORT ?? 3001);
  await app.listen(port);
  console.log(`Orion API ready on http://localhost:${port}/api`);
}

bootstrap();
