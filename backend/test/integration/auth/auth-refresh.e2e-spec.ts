import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { createTestApp } from '../support/app-factory';

const EMAIL = 'e2e-refresh@empreendai.com';

// supertest não persiste cookies entre chamadas de request() separadas —
// extraímos o par nome=valor do Set-Cookie à mão e repassamos no header
// Cookie da próxima chamada.
function extractRefreshCookie(response: request.Response): string {
  const setCookie = response.headers['set-cookie'] as unknown as
    string[] | undefined;
  const cookie = setCookie?.find((c) => c.startsWith('refreshToken='));
  if (!cookie) {
    throw new Error('refreshToken cookie ausente na resposta');
  }
  return cookie.split(';')[0];
}

describe('Auth refresh e logout (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await request(app.getHttpServer()).post('/api/v1/auth/register').send({
      email: EMAIL,
      password: 'senha12345',
      name: 'Usuário E2E Refresh',
      businessName: 'Negócio E2E Refresh',
    });
  });

  afterAll(async () => {
    await prisma.business.deleteMany({
      where: { name: 'Negócio E2E Refresh' },
    });
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    await app.close();
  });

  // Cada teste faz o próprio login — login() sempre emite e persiste um
  // refresh novo, então independe do que um teste anterior rotacionou ou
  // invalidou.
  function login() {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: EMAIL, password: 'senha12345' })
      .expect(200);
  }

  it('login devolve accessToken+user no corpo e o refresh só no cookie httpOnly', async () => {
    const response = await login();

    const body = response.body as {
      accessToken: string;
      user: { email: string };
      refreshToken?: string;
    };
    expect(body.accessToken).toEqual(expect.any(String));
    expect(body.user.email).toBe(EMAIL);
    expect(body.refreshToken).toBeUndefined();

    const setCookie = (
      response.headers['set-cookie'] as unknown as string[]
    ).join(';');
    expect(setCookie).toContain('refreshToken=');
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toContain('Path=/api/v1/auth');
    expect(setCookie).toMatch(/SameSite=Lax/i);
  });

  it('renova o access token e rotaciona o cookie', async () => {
    const loginResponse = await login();
    const cookie = extractRefreshCookie(loginResponse);

    const refreshResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .expect(200);

    const body = refreshResponse.body as { accessToken: string };
    expect(body.accessToken).toEqual(expect.any(String));

    // O refresh token tem jti (garante unicidade mesmo no mesmo segundo);
    // o access token não precisa disso — ele não é comparado nem
    // persistido, então não há invariante de negócio em ser "diferente do
    // anterior" quando emitido no mesmo segundo do login.
    const newCookie = extractRefreshCookie(refreshResponse);
    expect(newCookie).not.toBe(cookie);
  });

  it('rejeita refresh sem cookie', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/refresh').expect(401);
  });

  it('rejeita reuso do cookie antigo depois de uma rotação', async () => {
    const loginResponse = await login();
    const cookie = extractRefreshCookie(loginResponse);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .expect(401);
  });

  it('logout limpa o cookie e invalida a sessão de refresh', async () => {
    const loginResponse = await login();
    const cookie = extractRefreshCookie(loginResponse);
    const accessToken = (loginResponse.body as { accessToken: string })
      .accessToken;

    const logoutResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    const clearedCookie = (
      logoutResponse.headers['set-cookie'] as unknown as string[]
    ).join(';');
    expect(clearedCookie).toMatch(/refreshToken=;/);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .expect(401);
  });

  it('rejeita logout sem token de acesso', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/logout').expect(401);
  });
});
