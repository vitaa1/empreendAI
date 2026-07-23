import { INestApplication } from '@nestjs/common';
import request from 'supertest';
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

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp((builder) =>
      builder.overrideProvider(LLM_PROVIDER).useValue(buildFakeLlmProvider()),
    ));

    ownerToken = await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
  });

  afterAll(async () => {
    await prisma.message.deleteMany({
      where: { conversation: { business: { name: OWNER_BUSINESS } } },
    });
    await prisma.conversation.deleteMany({
      where: { business: { name: OWNER_BUSINESS } },
    });
    await prisma.business.deleteMany({ where: { name: OWNER_BUSINESS } });
    await prisma.user.deleteMany({ where: { email: OWNER_EMAIL } });
    await app.close();
  });

  it('rejeita acesso sem token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .send({ id: 'conv-sem-token', messages: [] })
      .expect(401);
  });

  it('processa uma mensagem, transmite a resposta via streaming e persiste a conversa', async () => {
    const conversationId = 'e2e-conv-1';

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
  });

  it('rejeita conversa que pertence a outro negócio', async () => {
    const otherToken = await registerAndLogin(
      app,
      'e2e-agent-outro@empreendai.com',
      'Negócio E2E Agent Outro',
    );

    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        id: 'e2e-conv-1',
        messages: [
          { id: 'm2', role: 'user', parts: [{ type: 'text', text: 'oi' }] },
        ],
      })
      .expect(403);

    await prisma.business.deleteMany({
      where: { name: 'Negócio E2E Agent Outro' },
    });
    await prisma.user.deleteMany({
      where: { email: 'e2e-agent-outro@empreendai.com' },
    });
  });
});
