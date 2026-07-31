import { AgentRoute } from '@prisma/client';
import { tapGraph, type GraphEvent, type LlmCallInfo } from './graph-tap';

async function* eventsOf(events: GraphEvent[]): AsyncIterable<GraphEvent> {
  for (const event of events) {
    yield event;
  }
}

function routerEnd(output: unknown): GraphEvent {
  return { event: 'on_chain_end', name: 'router', data: { output } };
}

async function drain(events: GraphEvent[]): Promise<{
  seen: GraphEvent[];
  routes: AgentRoute[];
  tools: GraphEvent[];
  llmCalls: LlmCallInfo[];
}> {
  const routes: AgentRoute[] = [];
  const tools: GraphEvent[] = [];
  const llmCalls: LlmCallInfo[] = [];
  const seen: GraphEvent[] = [];
  for await (const event of tapGraph(eventsOf(events), {
    onRoute: (r) => routes.push(r),
    onTool: (e) => tools.push(e),
    onLlmCall: (info) => llmCalls.push(info),
  })) {
    seen.push(event);
  }
  return { seen, routes, tools, llmCalls };
}

describe('tapGraph', () => {
  it('extrai a rota do on_chain_end do nó router', async () => {
    const { routes } = await drain([routerEnd({ route: AgentRoute.SALES })]);

    expect(routes).toEqual([AgentRoute.SALES]);
  });

  // O tap não pode consumir nem reordenar nada: o que sai daqui alimenta o
  // adapter do Vercel AI SDK, que monta o texto do chat.
  it('repassa todos os eventos, na ordem, sem alterá-los', async () => {
    const events: GraphEvent[] = [
      { event: 'on_chain_start', name: 'router' },
      routerEnd({ route: AgentRoute.FINANCE }),
      { event: 'on_chat_model_stream', name: 'modelo' },
      { event: 'on_chain_end', name: 'finance' },
    ];

    const { seen } = await drain(events);

    expect(seen).toEqual(events);
  });

  it('ignora on_chain_end de outros nós', async () => {
    const { routes } = await drain([
      { event: 'on_chain_end', name: 'finance', data: { output: {} } },
      { event: 'on_chain_end', name: 'tools', data: { output: {} } },
    ]);

    expect(routes).toEqual([]);
  });

  // A saída do grafo é fronteira: um valor fora do enum não pode virar
  // rota, senão o frontend recebe um rótulo que não sabe renderizar e o
  // banco recusa o insert no meio do flush do stream.
  it.each([
    ['rota fora do enum', { route: 'JURIDICO' }],
    ['payload sem rota', {}],
    ['output nulo', null],
    ['output não-objeto', 'FINANCE'],
    // AgentRoute é um objeto literal do Prisma client, então `route in
    // AgentRoute` responde true para tudo que vem de Object.prototype —
    // "toString" seria aceito como rota e chegaria ao INSERT e à UI.
    ['nome herdado de Object.prototype', { route: 'toString' }],
    ['constructor', { route: 'constructor' }],
    ['hasOwnProperty', { route: 'hasOwnProperty' }],
  ])('não emite rota quando o output é %s', async (_label, output) => {
    const { routes } = await drain([routerEnd(output)]);

    expect(routes).toEqual([]);
  });

  // O rastro das tools sai daqui, e não dos chunks do adapter: foi ler os
  // chunks que fez os carimbos pararem de ser persistidos em silêncio.
  it('repassa os três eventos de tool ao coletor', async () => {
    const { tools } = await drain([
      { event: 'on_tool_start', name: 'consultarVendas', run_id: 'run-1' },
      { event: 'on_tool_end', run_id: 'run-1' },
      { event: 'on_tool_error', run_id: 'run-2' },
    ]);

    expect(tools.map((t) => t.event)).toEqual([
      'on_tool_start',
      'on_tool_end',
      'on_tool_error',
    ]);
  });

  it('não manda ao coletor evento que não é de tool', async () => {
    const { tools } = await drain([
      { event: 'on_chat_model_stream', name: 'modelo' },
      { event: 'on_chain_start', name: 'finance' },
      routerEnd({ route: AgentRoute.FINANCE }),
    ]);

    expect(tools).toEqual([]);
  });

  it('não emite nada quando o router nunca termina', async () => {
    const { routes } = await drain([
      { event: 'on_chain_start', name: 'router' },
    ]);

    expect(routes).toEqual([]);
  });

  describe('chamadas de LLM (tokens e latência)', () => {
    // ls_model_name e langgraph_node são chaves de metadata reais do
    // @langchain/core e do @langchain/langgraph respectivamente — não
    // inventadas para o teste (ver comentário em graph-tap.ts). Os VALORES
    // de node usados aqui ('finance', 'sales' etc.) são sintéticos, só para
    // testar o pareamento/extração do tapGraph em isolamento — na prática o
    // LangGraph real sempre manda "agent" para os especialistas de domínio
    // (ver o comentário em LlmCallInfo.node); esse teste não afirma o
    // contrário, só não depende disso para verificar a lógica local.
    function llmStart(runId: string, node: string, model: string): GraphEvent {
      return {
        event: 'on_chat_model_start',
        run_id: runId,
        metadata: { langgraph_node: node, ls_model_name: model },
      };
    }

    function llmEnd(runId: string, output: unknown): GraphEvent {
      return { event: 'on_chat_model_end', run_id: runId, data: { output } };
    }

    it('emite nó, modelo e tokens quando o modelo reporta usage_metadata', async () => {
      const { llmCalls } = await drain([
        llmStart('run-1', 'finance', 'gemini-flash-latest'),
        llmEnd('run-1', {
          usage_metadata: { input_tokens: 120, output_tokens: 40 },
        }),
      ]);

      expect(llmCalls).toEqual([
        {
          node: 'finance',
          model: 'gemini-flash-latest',
          latencyMs: expect.any(Number),
          inputTokens: 120,
          outputTokens: 40,
        },
      ]);
    });

    // O FakeStreamingChatModel/FakeListChatModel dos e2e não reporta
    // usage_metadata — sem isto, o log de observabilidade quebraria ou
    // sumiria justamente nos testes que hoje sustentam o fluxo do agente.
    it('tolera ausência de usage_metadata, emitindo tokens nulos', async () => {
      const { llmCalls } = await drain([
        llmStart('run-1', 'sales', 'fake-model'),
        llmEnd('run-1', {}),
      ]);

      expect(llmCalls).toEqual([
        {
          node: 'sales',
          model: 'fake-model',
          latencyMs: expect.any(Number),
          inputTokens: null,
          outputTokens: null,
        },
      ]);
    });

    it('mede a latência decorrida entre o início e o fim da chamada', async () => {
      jest.useFakeTimers();
      try {
        async function* events(): AsyncIterable<GraphEvent> {
          yield llmStart('run-1', 'finance', 'gemini-flash-latest');
          jest.advanceTimersByTime(150);
          yield llmEnd('run-1', {});
        }

        const llmCalls: LlmCallInfo[] = [];
        for await (const event of tapGraph(events(), {
          onRoute: () => {},
          onTool: () => {},
          onLlmCall: (info) => llmCalls.push(info),
        })) {
          void event;
        }

        expect(llmCalls[0].latencyMs).toBe(150);
      } finally {
        jest.useRealTimers();
      }
    });

    it('não emite nada para on_chat_model_end sem um on_chat_model_start correspondente', async () => {
      const { llmCalls } = await drain([llmEnd('run-orfao', {})]);

      expect(llmCalls).toEqual([]);
    });

    it('não confunde chamadas concorrentes de LLM (pareamento por run_id)', async () => {
      const { llmCalls } = await drain([
        llmStart('run-1', 'finance', 'modelo-a'),
        llmStart('run-2', 'sales', 'modelo-b'),
        llmEnd('run-2', {
          usage_metadata: { input_tokens: 10, output_tokens: 5 },
        }),
        llmEnd('run-1', {
          usage_metadata: { input_tokens: 20, output_tokens: 8 },
        }),
      ]);

      expect(llmCalls.map((c) => c.node)).toEqual(['sales', 'finance']);
      expect(llmCalls.map((c) => c.inputTokens)).toEqual([10, 20]);
    });
  });
});
