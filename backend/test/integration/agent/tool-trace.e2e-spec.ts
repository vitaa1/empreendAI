import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FakeStreamingChatModel } from '@langchain/core/utils/testing';
import { AIMessageChunk, BaseMessage } from '@langchain/core/messages';
import { ChatGenerationChunk } from '@langchain/core/outputs';
import type { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';
import { PrismaService } from '../../../src/prisma/prisma.service';
import {
  LLM_PROVIDER,
  LLMProvider,
} from '../../../src/agent/llm/llm-provider.interface';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const OWNER_EMAIL = 'e2e-tooltrace@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Tool Trace';
const ANSWER = 'Seu faturamento foi R$ 0,00.';

// Modelo que roda um ciclo ReAct de verdade: na primeira chamada pede a tool,
// depois de receber o ToolMessage responde texto. É o que faz o grafo emitir
// on_tool_start/on_tool_end reais e o adapter do Vercel AI SDK produzir os
// chunks reais — o caminho inteiro que os testes unitários mockavam.
class ReactFakeModel extends FakeStreamingChatModel {
  // O bindTools da classe base faz `new FakeStreamingChatModel(...)` fixo, ou
  // seja, devolve a BASE e descarta esta subclasse — o especialista receberia
  // um modelo sem chunks e o grafo entraria em loop de tool. Devolver `this`
  // mantém o comportamento definido abaixo depois do bind.
  bindTools(): this {
    return this;
  }

  async *_streamResponseChunks(
    messages: BaseMessage[],
    _options: this['ParsedCallOptions'],
    runManager?: CallbackManagerForLLMRun,
  ): AsyncGenerator<ChatGenerationChunk> {
    // getType() e não `instanceof`: o ToolMessage que volta do ToolNode pode
    // vir de outra instância do módulo @langchain/core, e um instanceof que
    // falha aqui vira loop infinito de tool no grafo.
    const jaChamouTool = messages.some((m) => m.getType() === 'tool');

    const message = jaChamouTool
      ? new AIMessageChunk({ content: ANSWER })
      : new AIMessageChunk({
          content: '',
          tool_call_chunks: [
            {
              name: 'consultarIndicadores',
              args: JSON.stringify({ mes: '2026-07' }),
              id: 'call-1',
              index: 0,
              type: 'tool_call_chunk',
            },
          ],
        });

    const text = typeof message.content === 'string' ? message.content : '';
    const chunk = new ChatGenerationChunk({ message, text });
    yield chunk;
    // Sem handleLLMNewToken o tracer não emite on_chat_model_stream, e o
    // adapter nunca vê o texto — o chat sairia mudo.
    await runManager?.handleLLMNewToken(
      text,
      undefined,
      undefined,
      undefined,
      undefined,
      { chunk },
    );
  }
}

function buildProvider(): LLMProvider {
  const model = new ReactFakeModel({});
  return { getModel: () => model };
}

// Este arquivo existe por causa de um bug que passou por DUAS fases sem
// nenhum teste falhar: o rastro das tools era lido dos chunks do
// @ai-sdk/langchain, escutando "tool-input-available" — que o adapter nunca
// emite no caminho streamEvents (ele manda "tool-input-start"). Os testes
// unitários fabricavam o chunk que o adapter deveria emitir, então passavam;
// em produção nada era gravado e os carimbos sumiam no F5.
//
// A lição vira este teste: exercitar o adapter DE VERDADE, com uma tool DE
// VERDADE, e conferir o que ficou no banco.
describe('Rastro de tools persistido (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp((builder) =>
      builder.overrideProvider(LLM_PROVIDER).useValue(buildProvider()),
    ));
    token = await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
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

  it('grava nome, argumentos, resultado e latência da tool executada', async () => {
    const conversationId = randomUUID();

    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: conversationId,
        messages: [
          {
            id: 'm1',
            role: 'user',
            parts: [{ type: 'text', text: 'quanto faturei esse mês?' }],
          },
        ],
      })
      .expect(200);

    const [, assistant] = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
    });

    const toolCalls = assistant.toolCalls as unknown as {
      toolName: string;
      input: unknown;
      output: unknown;
      latencyMs: number;
    }[];

    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0].toolName).toBe('consultarIndicadores');
    // Argumentos: o adapter os descarta, só o evento do grafo os tem.
    expect(toolCalls[0].input).toEqual({ mes: '2026-07' });
    // Output desembrulhado (objeto de negócio), nunca o ToolMessage cru.
    expect(toolCalls[0].output).toMatchObject({ month: '2026-07' });
    expect(typeof toolCalls[0].latencyMs).toBe('number');
  });

  it('devolve o carimbo da tool no histórico, para sobreviver ao F5', async () => {
    const conversationId = randomUUID();

    await request(app.getHttpServer())
      .post('/api/v1/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: conversationId,
        messages: [
          {
            id: 'm1',
            role: 'user',
            parts: [{ type: 'text', text: 'quanto faturei esse mês?' }],
          },
        ],
      })
      .expect(200);

    const response = await request(app.getHttpServer())
      .get(`/api/v1/agent/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const assistant = (
      response.body as {
        role: string;
        parts: { type: string; toolName?: string }[];
      }[]
    ).find((m) => m.role === 'assistant');

    const carimbo = assistant?.parts.find((p) => p.type === 'dynamic-tool');
    expect(carimbo?.toolName).toBe('consultarIndicadores');
  });
});
