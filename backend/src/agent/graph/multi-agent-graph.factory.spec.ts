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
  /** Stream do modelo COM tools ligadas — só o especialista usa. */
  stream: jest.Mock;
  /** Stream do modelo cru, sem bindTools — só o nó geral usa. */
  bareStream: jest.Mock;
  bindTools: jest.Mock;
  routerInvoke: jest.Mock;
  buildByRoute: jest.Mock;
}

function buildHarness(routeDecision: AgentRoute, texto = 'resposta'): Harness {
  // Dois mocks distintos de propósito: é o que permite provar que o nó geral
  // fala com o modelo SEM tools, em vez de só assumir.
  const streamOf = () =>
    jest
      .fn()
      .mockResolvedValue(
        asyncIterableOf([new AIMessageChunk({ content: texto })]),
      );
  const stream = streamOf();
  const bareStream = streamOf();
  const routerInvoke = jest.fn().mockResolvedValue({ route: routeDecision });
  const bindTools = jest.fn().mockReturnValue({ stream });

  const fakeModel = {
    bindTools,
    withStructuredOutput: jest.fn().mockReturnValue({ invoke: routerInvoke }),
    stream: bareStream,
  } as unknown as BaseChatModel;
  const llmProvider: LLMProvider = { getModel: () => fakeModel };

  const buildByRoute = jest.fn().mockResolvedValue({
    [AgentRoute.FINANCE]: [fakeTool],
    [AgentRoute.SALES]: [fakeTool],
    [AgentRoute.ANALYST]: [fakeTool],
    [AgentRoute.GENERAL]: [],
  });
  const toolsProvider = { buildByRoute } as unknown as ToolsProvider;

  return {
    factory: new MultiAgentGraphFactory(
      llmProvider,
      toolsProvider,
      new SpecialistGraphFactory(llmProvider),
    ),
    stream,
    bareStream,
    bindTools,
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

  // O Geral responde fora do domínio do negócio; se ele chegasse ao modelo
  // com tools ligadas, uma pergunta casual poderia disparar uma ação real.
  // Por isso o teste distingue o modelo cru do modelo com bindTools, em vez
  // de só conferir o texto da resposta.
  it('responde pelo nó geral falando com o modelo SEM tools ligadas', async () => {
    const { factory, stream, bareStream } = buildHarness(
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
    expect(bareStream).toHaveBeenCalledTimes(1);
    expect(stream).not.toHaveBeenCalled();
  });

  // Espelho do teste acima: o especialista SEMPRE fala com o modelo com
  // tools, nunca com o cru.
  it('faz o especialista falar com o modelo com tools ligadas', async () => {
    const { factory, stream, bareStream, bindTools } = buildHarness(
      AgentRoute.FINANCE,
    );
    const graph = await factory.build();

    await graph.invoke(
      { messages: [new HumanMessage('quanto gastei?')] },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(stream).toHaveBeenCalledTimes(1);
    expect(bareStream).not.toHaveBeenCalled();
    // Um bind por especialista; o nó geral não entra na conta.
    expect(bindTools).toHaveBeenCalledTimes(3);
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

  // Uma chamada só: o catálogo é montado uma vez e particionado por rota.
  // Com um pedido por especialista, as 9 tools locais eram instanciadas 3x
  // por mensagem de chat.
  it('pede o catálogo particionado ao ToolsProvider uma única vez', async () => {
    const { factory, buildByRoute } = buildHarness(AgentRoute.FINANCE);

    await factory.build();

    expect(buildByRoute).toHaveBeenCalledTimes(1);
    expect(buildByRoute).toHaveBeenCalledWith();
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
