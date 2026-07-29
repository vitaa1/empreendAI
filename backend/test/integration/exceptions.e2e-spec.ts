import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ConversationsService } from '../../src/agent/conversations/conversations.service';
import { createTestApp } from './support/app-factory';
import { registerAndLogin } from './support/auth-helper';

const OWNER_EMAIL = 'e2e-excecoes@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Exceções';

describe('Filtro global de exceções (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp((builder) =>
      builder.overrideProvider(ConversationsService).useValue({
        // Só o método que este endpoint chama precisa existir — o stub
        // simula uma falha inesperada (não uma HttpException curada) para
        // provar que o filtro global genericiza em vez de vazar detalhe.
        getMessages: () => {
          throw new Error('conexão perdida com o Postgres às 03:14');
        },
      }),
    ));
    token = await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
  });

  afterAll(async () => {
    await prisma.business.deleteMany({ where: { name: OWNER_BUSINESS } });
    await prisma.user.deleteMany({ where: { email: OWNER_EMAIL } });
    await app.close();
  });

  it('genericiza uma exceção inesperada em 500, sem vazar a mensagem interna', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/agent/conversations/${randomUUID()}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .expect(500);

    expect(response.body).toEqual({
      statusCode: 500,
      message: 'Erro interno do servidor',
    });
    expect(JSON.stringify(response.body)).not.toContain('Postgres');
  });
});
