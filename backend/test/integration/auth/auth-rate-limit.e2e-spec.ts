import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AUTH_THROTTLE_LIMIT } from '../../../src/auth/auth.controller';
import { createTestApp } from '../support/app-factory';

describe('Rate limiting de auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await createTestApp(undefined, { keepThrottler: true }));
  });

  afterAll(async () => {
    await app.close();
  });

  // Achado da revisão de segurança da Fase 5: login é alvo clássico de
  // brute-force, e register vaza "e-mail já cadastrado" — sem limite
  // dedicado, os dois ficariam só sob o default global genérico.
  it('limita POST /auth/login além do limite configurado', async () => {
    const server = app.getHttpServer();
    let last: request.Response;
    for (let i = 0; i <= AUTH_THROTTLE_LIMIT; i++) {
      last = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: 'nao-existe@empreendai.com', password: 'errada' });
    }
    expect(last!.status).toBe(429);
  });

  it('limita POST /auth/register além do limite configurado', async () => {
    const server = app.getHttpServer();
    let last: request.Response;
    for (let i = 0; i <= AUTH_THROTTLE_LIMIT; i++) {
      last = await request(server).post('/api/v1/auth/register').send({});
    }
    expect(last!.status).toBe(429);
  });

  // /auth/refresh exige um JWT assinado, mas ainda é superfície de força
  // bruta (achado da revisão de segurança) — mesmo limite dos outros dois.
  it('limita POST /auth/refresh além do limite configurado', async () => {
    const server = app.getHttpServer();
    let last: request.Response;
    for (let i = 0; i <= AUTH_THROTTLE_LIMIT; i++) {
      last = await request(server).post('/api/v1/auth/refresh');
    }
    expect(last!.status).toBe(429);
  });
});
