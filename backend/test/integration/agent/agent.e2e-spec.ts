import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AgentRoute } from '@prisma/client';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { PrismaService } from '../../../src/prisma/prisma.service';
import {
  LLM_PROVIDER,
  LLMProvider,
} from '../../../src/agent/llm/llm-provider.interface';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const OWNER_EMAIL = 'e2e-agent@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Agent';
const OTHER_EMAIL = 'e2e-agent-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Agent Outro';
const FAKE_ANSWER = 'Você faturou R$ 250,00 este mês.';

// FakeListChatModel é um BaseChatModel de verdade (não um objeto plano) —
// passa pelo mecanismo real de callbacks/tracing do LangChain, o que é
// necessário para graph.streamEvents() emitir eventos de streaming de
// verdade. Um fake "objeto simples" com só bindTools()/stream() não gera
// esses eventos, porque não é um Runnable de verdade.
function buildFakeLlmProvider(): LLMProvider {
  const fakeModel = new FakeListChatModel({ responses: [FAKE_ANSWER] });
  return { getModel: () => fakeModel };
}

describe('Agent chat (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let conversationId: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp((builder) =>
      builder.overrideProvider(LLM_PROVIDER).useValue(buildFakeLlmProvider()),
    ));

    ownerToken = await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
  });

  afterAll(async () => {
    const businessNames = [OWNER_BUSINESS, OTHER_BUSINESS];
    await prisma.message.deleteMany({
      where: { conversation: { business: { name: { in: businessNames } } } },
    });
    await prisma.conversation.deleteMany({
      where: { business: { name: { in: businessNames } } },
    });
    await prisma.business.deleteMany({
      where: { name: { in: businessNames } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [OWNER_EMAIL, OTHER_EMAIL] } },
    });
    await app.close();
  });

  it('rejeita acesso sem token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .send({ id: randomUUID(), messages: [] })
      .expect(401);
  });

  it('rejeita id de conversa que não é um UUID', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: 'não-e-um-uuid',
        messages: [
          { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'oi' }] },
        ],
      })
      .expect(400);
  });

  it('processa uma mensagem, transmite a resposta via streaming e persiste a conversa', async () => {
    conversationId = randomUUID();

    const response = await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: conversationId,
        messages: [
          {
            id: 'm1',
            role: 'user',
            parts: [{ type: 'text', text: 'quanto vendi esse mês?' }],
          },
        ],
      })
      .expect(200);

    expect(response.text.length).toBeGreaterThan(0);
    expect(response.text).toContain('text-delta');

    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
    });
    expect(conversation?.businessId).toBeDefined();

    const messages = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
    });

    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      role: 'USER',
      content: 'quanto vendi esse mês?',
    });
    expect(messages[1]).toMatchObject({
      role: 'ASSISTANT',
      content: FAKE_ANSWER,
    });

    // O FakeListChatModel responde texto puro, então o withStructuredOutput
    // do router lança e ele cai no fallback — que é ANALYST justamente por
    // ser o único especialista sem tool de escrita. Este é o caminho de
    // degradação real, não um artefato do teste.
    expect(messages[0].route).toBeNull();
    expect(messages[1].route).toBe(AgentRoute.ANALYST);
  });

  // A rota precisa voltar pelo endpoint de histórico, senão o carimbo
  // aparece ao vivo e some no F5.
  it('devolve a rota no histórico da conversa', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/agent/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const assistant = (
      response.body as {
        role: string;
        parts: { type: string; data?: unknown }[];
      }[]
    ).find((m) => m.role === 'assistant');

    expect(assistant?.parts[0]).toEqual({
      type: 'data-route',
      data: { route: AgentRoute.ANALYST },
    });
  });

  it('aceita o campo "trigger" enviado pelo DefaultChatTransport real do Vercel AI SDK', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: randomUUID(),
        trigger: 'submit-message',
        messages: [
          { id: 'm3', role: 'user', parts: [{ type: 'text', text: 'oi' }] },
        ],
      })
      .expect(200);
  });

  it('rejeita conversa que pertence a outro negócio', async () => {
    const otherToken = await registerAndLogin(app, OTHER_EMAIL, OTHER_BUSINESS);

    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        id: conversationId,
        messages: [
          { id: 'm2', role: 'user', parts: [{ type: 'text', text: 'oi' }] },
        ],
      })
      .expect(403);
  });
});
