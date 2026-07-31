import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';

// Único lugar que decide como a aplicação é montada, seja em produção
// (main.ts) ou nos testes de integração (app-factory.ts). Duplicar isso é
// como o cookie-parser (ou qualquer configuração futura) acabaria existindo
// só em um dos dois — main.ts rodando certo, e-mail e cookie httpOnly nunca
// chegando ao supertest, ou vice-versa.
export function configureApp(app: INestApplication): void {
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    // Sem isto o navegador descarta o Set-Cookie do refresh token em
    // qualquer resposta cross-origin — mesmo com sameSite:'lax', o cookie
    // simplesmente não é aceito sem credentials:true dos dois lados
    // (aqui e no `credentials:'include'` do fetch do frontend).
    credentials: true,
  });
  app.use(cookieParser());
  // Raiz ("/") fica de fora do prefixo — serve de health check simples para infra (load balancer, Docker healthcheck).
  app.setGlobalPrefix('api/v1', { exclude: ['/'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
