import { INestApplication } from '@nestjs/common';
import request from 'supertest';

const DEFAULT_PASSWORD = 'senha12345';

export async function registerAndLogin(
  app: INestApplication,
  email: string,
  businessName: string,
): Promise<string> {
  await request(app.getHttpServer()).post('/api/v1/auth/register').send({
    email,
    password: DEFAULT_PASSWORD,
    name: 'Usuário E2E',
    businessName,
  });

  const loginResponse = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password: DEFAULT_PASSWORD });

  return (loginResponse.body as { accessToken: string }).accessToken;
}
