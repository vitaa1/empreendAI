import { AgentRoute } from '@prisma/client';
import { AIMessageChunk, HumanMessage } from '@langchain/core/messages';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { LLMProvider } from '../llm/llm-provider.interface';
import { ToolsProvider } from '../tools/tools.provider';
import { SpecialistGraphFactory } from './specialist-graph.factory';
import { MultiAgentGraphFactory } from './multi-agent-graph.factory';

function asyncIterableOf<T>(items: T[]): AsyncIterable<T> {
  return {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        next: () =>
          Promise.resolve(
            i < items.length
              ? { value: items[i++], done: false as const }
              : { value: undefined, done: true as const },
          ),
      };
    },
  };
}

const fakeTool = tool(async () => 'resultado da tool', {
  name: 'fake_tool',
  description: 'tool fake',
  schema: z.object({}),
});

interface Harness {
  factory: MultiAgentGraphFactory;
  stream: jest.Mock;
  routerInvoke: jest.Mock;
  buildByRoute: jest.Mock;
}

function buildHarness(routeDecision: AgentRoute, texto = 'resposta'): Harness {
  const stream = jest
    .fn()
    .mockResolvedValue(
      asyncIterableOf([new AIMessageChunk({ content: texto })]),
    );
  const routerInvoke = jest.fn().mockResolvedValue({ route: routeDecision });

  const fakeModel = {
    bindTools: jest.fn().mockReturnValue({ stream }),
    withStructuredOutput: jest.fn().mockReturnValue({ invoke: routerInvoke }),
    stream,
  } as unknown as BaseChatModel;
  const llmProvider: LLMProvider = { getModel: () => fakeModel };

  const buildByRoute = jest.fn().mockResolvedValue([fakeTool]);
  const toolsProvider = { buildByRoute } as unknown as ToolsProvider;

  return {
    factory: new MultiAgentGraphFactory(
      llmProvider,
      toolsProvider,
      new SpecialistGraphFactory(llmProvider),
    ),
    stream,
    routerInvoke,
    buildByRoute,
  };
}

describe('MultiAgentGraphFactory', () => {
  it.each([
    [AgentRoute.FINANCE],
    [AgentRoute.SALES],
    [AgentRoute.ANALYST],
    [AgentRoute.GENERAL],
  ])('grava no estado a rota %s escolhida pelo router', async (route) => {
    const { factory } = buildHarness(route);
    const graph = await factory.build();

    const result = await graph.invoke(
      { messages: [new HumanMessage('oi')] },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(result.route).toBe(route);
  });

  // O subgrafo do especialista precisa responder de dentro do grafo pai —
  // é a mensagem dele que vira o texto do chat.
  it('deixa o especialista responder e acumula a resposta no estado do pai', async () => {
    const { factory } = buildHarness(AgentRoute.FINANCE, 'gastou R$ 200');
    const graph = await factory.build();

    const result = await graph.invoke(
      { messages: [new HumanMessage('quanto gastei?')] },
      { configurable: { businessId: 'biz-1' } },
    );

    const last = result.messages[result.messages.length - 1];
    expect(last.content).toBe('gastou R$ 200');
  });

  it('responde pelo nó geral, sem tool nenhuma, quando a rota é GENERAL', async () => {
    const { factory, buildByRoute } = buildHarness(
      AgentRoute.GENERAL,
      'Ulan Bator.',
    );
    const graph = await factory.build();

    const result = await graph.invoke(
      { messages: [new HumanMessage('capital da Mongólia?')] },
      { configurable: { businessId: 'biz-1' } },
    );

    const last = result.messages[result.messages.length - 1];
    expect(last.content).toBe('Ulan Bator.');
    // Nada de tools para o Geral: nem sequer é perguntado ao ToolsProvider.
    expect(buildByRoute).not.toHaveBeenCalledWith(AgentRoute.GENERAL);
  });

  // Fronteira de isolamento multi-tenant: o businessId chega às tools por
  // config.configurable, e agora precisa atravessar dois níveis de grafo.
  it('propaga o businessId do grafo pai até dentro do subgrafo', async () => {
    const { factory, stream } = buildHarness(AgentRoute.SALES);
    const graph = await factory.build();

    await graph.invoke(
      { messages: [new HumanMessage('oi')] },
      { configurable: { businessId: 'biz-42' } },
    );

    const configArg = stream.mock.calls[0][1] as {
      configurable?: { businessId?: string };
    };
    expect(configArg?.configurable?.businessId).toBe('biz-42');
  });

  // Cada especialista só pode receber o próprio subconjunto — é o motivo
  // de existir da fase inteira.
  it('pede ao ToolsProvider as tools de cada rota, uma vez por rota', async () => {
    const { factory, buildByRoute } = buildHarness(AgentRoute.FINANCE);

    await factory.build();

    expect(
      buildByRoute.mock.calls.map(([r]) => r as AgentRoute).sort(),
    ).toEqual(
      [AgentRoute.ANALYST, AgentRoute.FINANCE, AgentRoute.SALES].sort(),
    );
  });

  it('não chama o modelo do especialista quando o router ainda não decidiu', async () => {
    const { factory, routerInvoke, stream } = buildHarness(AgentRoute.ANALYST);
    const graph = await factory.build();

    await graph.invoke(
      { messages: [new HumanMessage('oi')] },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(routerInvoke).toHaveBeenCalledTimes(1);
    expect(stream).toHaveBeenCalledTimes(1);
  });
});
