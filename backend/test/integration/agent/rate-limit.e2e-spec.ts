import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  CHAT_THROTTLE_LIMIT,
  MESSAGES_THROTTLE_LIMIT,
} from '../../../src/agent/agent.controller';
import { createTestApp } from '../support/app-factory';

describe('Rate limiting (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // keepThrottler: os demais e2e martelam estes mesmos endpoints e
    // dependem do guard neutralizado por padrão (ver app-factory.ts).
    ({ app } = await createTestApp(undefined, { keepThrottler: true }));
  });

  afterAll(async () => {
    await app.close();
  });

  // Sem token: o ThrottlerGuard é APP_GUARD (roda antes do JwtAuthGuard do
  // controller), então o 429 tem que vir antes mesmo da checagem de auth.
  it('limita POST /agent/chat além do limite configurado', async () => {
    const server = app.getHttpServer();
    let last: request.Response;
    for (let i = 0; i <= CHAT_THROTTLE_LIMIT; i++) {
      last = await request(server).post('/api/v1/agent/chat').send({});
    }
    expect(last!.status).toBe(429);
  });

  it('limita GET /agent/conversations/:id/messages além do limite configurado', async () => {
    const server = app.getHttpServer();
    let last: request.Response;
    for (let i = 0; i <= MESSAGES_THROTTLE_LIMIT; i++) {
      last = await request(server).get(
        '/api/v1/agent/conversations/00000000-0000-4000-8000-000000000000/messages',
      );
    }
    expect(last!.status).toBe(429);
  });
});
