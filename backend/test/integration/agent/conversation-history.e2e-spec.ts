import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { MessageRole } from '@prisma/client';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const BUSINESS_A = 'E2E Histórico A';
const BUSINESS_B = 'E2E Histórico B';
const EMAIL_A = 'e2e-historico-a@empreendai.com';
const EMAIL_B = 'e2e-historico-b@empreendai.com';

interface UIMessageResponse {
  id: string;
  role: string;
  parts: Record<string, unknown>[];
}

describe('Histórico da conversa (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokenA: string;
  let tokenB: string;
  let businessAId: string;
  const conversationId = randomUUID();

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tokenA = await registerAndLogin(app, EMAIL_A, BUSINESS_A);
    tokenB = await registerAndLogin(app, EMAIL_B, BUSINESS_B);

    const business = await prisma.business.findFirstOrThrow({
      where: { name: BUSINESS_A },
    });
    businessAId = business.id;

    // Semeia uma conversa direto no banco: o histórico é lido, não escrito,
    // por este endpoint — passar pelo chat exigiria um LLM real.
    await prisma.conversation.create({
      data: { id: conversationId, businessId: businessAId },
    });
    await prisma.message.create({
      data: {
        conversationId,
        role: MessageRole.USER,
        content: 'quanto vendi esse mês?',
        createdAt: new Date('2026-07-27T10:00:00Z'),
      },
    });
    await prisma.message.create({
      data: {
        conversationId,
        role: MessageRole.ASSISTANT,
        content: 'Você vendeu R$ 100,00.',
        toolCalls: [
          {
            toolCallId: 'call-1',
            toolName: 'consultarIndicadores',
            input: { mes: '2026-07' },
            output: { grossRevenue: 100 },
            latencyMs: 42,
          },
        ],
        createdAt: new Date('2026-07-27T10:00:05Z'),
      },
    });
  });

  afterAll(async () => {
    await prisma.message.deleteMany({ where: { conversationId } });
    await prisma.conversation.deleteMany({
      where: { business: { name: { in: [BUSINESS_A, BUSINESS_B] } } },
    });
    // Business antes de User: Business.ownerId referencia User, então a
    // ordem inversa viola a FK. O filtro do User é por e-mail porque o
    // negócio já não existe para relacionar.
    await prisma.business.deleteMany({
      where: { name: { in: [BUSINESS_A, BUSINESS_B] } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [EMAIL_A, EMAIL_B] } },
    });
    await app.close();
  });

  const getHistory = (token: string, id: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/agent/conversations/${id}/messages`)
      .set('Authorization', `Bearer ${token}`);

  it('exige autenticação', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/agent/conversations/${conversationId}/messages`)
      .expect(401);
  });

  it('devolve as mensagens em ordem cronológica no formato de UI', async () => {
    const response = await getHistory(tokenA, conversationId).expect(200);
    const messages = response.body as UIMessageResponse[];

    expect(messages).toHaveLength(2);
    expect(messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
    ]);
    expect(messages[0].parts).toEqual([
      { type: 'text', text: 'quanto vendi esse mês?' },
    ]);
    // id persistido (não gerado na resposta): sobrevive a recarregamentos.
    expect(messages[0].id).toEqual(expect.any(String));
  });

  it('devolve os carimbos das tools junto do texto (sobrevivem ao recarregamento)', async () => {
    const response = await getHistory(tokenA, conversationId).expect(200);
    const [, assistant] = response.body as UIMessageResponse[];

    expect(assistant.parts).toEqual([
      {
        type: 'dynamic-tool',
        toolName: 'consultarIndicadores',
        toolCallId: 'call-1',
        state: 'output-available',
        input: { mes: '2026-07' },
        output: { grossRevenue: 100 },
      },
      { type: 'text', text: 'Você vendeu R$ 100,00.' },
    ]);
  });

  // Contrato defensivo de API: frontend/src/lib/history.ts hoje decide
  // 'reset'/'login'/'empty' só pelo response.status (não lê o corpo), mas
  // o filtro global de exceções não deve alterar statusCode do corpo de
  // qualquer forma — é o campo que frontend/src/lib/chat-error.ts lê (via
  // JSON.parse) para o fluxo de POST /agent/chat, endpoint irmão deste.
  it('responde 403 quando a conversa é de outro negócio', async () => {
    const response = await getHistory(tokenB, conversationId).expect(403);
    expect(response.body).toMatchObject({ statusCode: 403 });
  });

  it('responde 404 quando a conversa não existe', async () => {
    const response = await getHistory(tokenA, randomUUID()).expect(404);
    expect(response.body).toMatchObject({ statusCode: 404 });
  });

  it('responde 400 quando o id não é um UUID', async () => {
    await getHistory(tokenA, 'nao-e-uuid').expect(400);
  });
});
