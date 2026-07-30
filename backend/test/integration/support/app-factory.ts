import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AppModule } from '../../../src/app.module';
import { configureApp } from '../../../src/common/configure-app';
import { PrismaService } from '../../../src/prisma/prisma.service';

export interface CreateTestAppOptions {
  // Os demais e2e martelam os endpoints com rate limit (chat, mensagens de
  // conversa) — sem neutralizar o guard por padrão, eles quebrariam entre
  // si. Só o e2e dedicado de rate limit precisa do guard real.
  keepThrottler?: boolean;
}

export async function createTestApp(
  customize?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
  options: CreateTestAppOptions = {},
): Promise<{
  app: INestApplication;
  prisma: PrismaService;
}> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (customize) {
    builder = customize(builder);
  }
  if (!options.keepThrottler) {
    builder = builder
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true });
  }
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  return { app, prisma: app.get(PrismaService) };
}
