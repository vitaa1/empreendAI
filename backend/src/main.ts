import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import ms from 'ms';
import { AppModule } from './app.module';
import { configureApp } from './common/configure-app';

async function bootstrap() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET environment variable is required');
  }
  if (!process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_REFRESH_SECRET environment variable is required');
  }
  // Se os dois coincidirem, um refresh token passaria a validar como access
  // token (JwtStrategy só rejeita pelo claim `type`, e a assinatura em si
  // bateria) — erro de configuração vira falha de boot, não vulnerabilidade
  // silenciosa em produção.
  if (process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_SECRET e JWT_REFRESH_SECRET devem ser diferentes');
  }
  // AuthController usa `ms()` pra converter isto no maxAge do cookie de
  // refresh — um formato que o pacote não reconhece lançaria em todo
  // login/refresh (500), não no boot. Falhar aqui é o mesmo tipo de erro
  // que os dois checks acima: configuração ruim vira falha de deploy.
  if (
    process.env.JWT_REFRESH_EXPIRES_IN &&
    ms(process.env.JWT_REFRESH_EXPIRES_IN as ms.StringValue) === undefined
  ) {
    throw new Error(
      'JWT_REFRESH_EXPIRES_IN não é um formato válido (ex.: "7d")',
    );
  }

  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(process.env.PORT ?? 3333);
}
void bootstrap();
