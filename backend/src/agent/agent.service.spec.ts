import { BadRequestException, Logger } from '@nestjs/common';
import { AgentRoute, MessageRole } from '@prisma/client';
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };
import { ConversationsService } from './conversations/conversations.service';
import { MultiAgentGraphFactory } from './graph/multi-agent-graph.factory';
import { ROUTER_STREAM_TAG } from './graph/router.node';

// `@ai-sdk/langchain` é ESM-only e o AgentService o carrega via import()
// dinâmico (ver comentário em agent.service.ts). Mockar um módulo ESM
// carregado dinamicamente exige `jest.unstable_mockModule` (a API estável
// `jest.mock` não intercepta o import() real, só o require() do CJS).
const toBaseMessages = jest.fn();
const toUIMessageStream = jest.fn();

jest.unstable_mockModule('@ai-sdk/langchain', () => ({
  toBaseMessages,
  toUIMessageStream,
}));

function streamOf(chunks: unknown[]): ReadableStream {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

describe('AgentService', () => {
  let AgentService: typeof import('./agent.service').AgentService;

  beforeAll(async () => {
    ({ AgentService } = await import('./agent.service'));
  });

  const buildUserMessage = (text: string): UIMessage =>
    ({
      id: 'msg-1',
      role: 'user',
      parts: [{ type: 'text', text }],
    }) as UIMessage;

  let conversationsService: jest.Mocked<
    Pick<
      ConversationsService,
      'ensureConversation' | 'loadHistory' | 'appendMessage'
    >
  >;
  let graphStreamEvents: jest.Mock;
  let graphFactory: jest.Mocked<Pick<MultiAgentGraphFactory, 'build'>>;

  beforeEach(() => {
    jest.clearAllMocks();

    conversationsService = {
      ensureConversation: jest.fn().mockResolvedValue(undefined),
      loadHistory: jest.fn().mockResolvedValue([]),
      appendMessage: jest.fn().mockResolvedValue(undefined),
    };
    graphStreamEvents = jest.fn().mockReturnValue('fake-graph-stream');
    graphFactory = {
      build: jest.fn().mockResolvedValue({ streamEvents: graphStreamEvents }),
    };

    toBaseMessages.mockResolvedValue(['fake-human-message']);
    toUIMessageStream.mockReturnValue(
      streamOf([
        { type: 'text-start', id: 'run-1' },
        { type: 'text-delta', id: 'run-1', delta: 'Resposta ' },
        { type: 'text-delta', id: 'run-1', delta: 'final' },
        { type: 'text-end', id: 'run-1' },
      ]),
    );
  });

  const readAllChunks = async (stream: ReadableStream): Promise<unknown[]> => {
    const reader = stream.getReader();
    const chunks: unknown[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    return chunks;
  };

  const buildService = () =>
    new AgentService(
      conversationsService as unknown as ConversationsService,
      graphFactory as unknown as MultiAgentGraphFactory,
    );

  it('lança BadRequestException quando a última mensagem não é do usuário', async () => {
    const service = buildService();
    const messages = [
      {
        id: 'm0',
        role: 'assistant',
        parts: [{ type: 'text', text: 'oi' }],
      } as UIMessage,
    ];

    await expect(
      service.streamChat('biz-1', 'conv-1', messages),
    ).rejects.toThrow(BadRequestException);
    expect(conversationsService.ensureConversation).not.toHaveBeenCalled();
  });

  it('lança BadRequestException quando a última mensagem não tem "parts" (shape inválido)', async () => {
    const service = buildService();
    const messages = [{ id: 'm0', role: 'user' } as unknown as UIMessage];

    await expect(
      service.streamChat('biz-1', 'conv-1', messages),
    ).rejects.toThrow(BadRequestException);
    expect(conversationsService.ensureConversation).not.toHaveBeenCalled();
  });

  it('garante a conversa, persiste a mensagem do usuário e invoca o grafo com o businessId isolado', async () => {
    const service = buildService();
    const messages = [buildUserMessage('quanto vendi esse mês?')];

    const result = await service.streamChat('biz-1', 'conv-1', messages);
    await readAllChunks(result);

    expect(conversationsService.ensureConversation).toHaveBeenCalledWith(
      'biz-1',
      'conv-1',
    );
    expect(conversationsService.loadHistory).toHaveBeenCalledWith(
      'biz-1',
      'conv-1',
    );
    expect(conversationsService.appendMessage).toHaveBeenCalledWith(
      'biz-1',
      'conv-1',
      MessageRole.USER,
      'quanto vendi esse mês?',
    );

    expect(toBaseMessages).toHaveBeenCalledWith([messages[0]]);

    // Tools e prompt saíram daqui: quem os escolhe é o router, dentro do
    // grafo multiagente (coberto em multi-agent-graph.factory.spec.ts). O
    // AgentService só monta o estado inicial e cuida do stream.
    expect(graphFactory.build).toHaveBeenCalledWith();

    // O estado leva só a conversa real; nenhuma SystemMessage nele. O
    // excludeTags impede que a chamada de LLM do router vire texto no chat
    // (sem ele, a resposta chega duplicada ao usuário).
    expect(graphStreamEvents).toHaveBeenCalledWith(
      { messages: ['fake-human-message'] },
      { version: 'v2', configurable: { businessId: 'biz-1' } },
      { excludeTags: [ROUTER_STREAM_TAG] },
    );
    // O adapter recebe o stream já com o tap de rota em volta, não o stream
    // cru do grafo.
    expect(toUIMessageStream).toHaveBeenCalledTimes(1);
    const tapped = toUIMessageStream.mock.calls[0][0] as object;
    expect(Symbol.asyncIterator in tapped).toBe(true);
  });

  // Caminho completo da rota: evento do grafo -> tap -> chunk data-route no
  // stream -> coluna Message.route. É o que faz o carimbo aparecer ao vivo e
  // sobreviver ao F5.
  describe('rota do agente', () => {
    // Espelha o adapter real: consome os eventos do grafo (é isso que faz o
    // tapRoute, que é lazy, efetivamente rodar) e só então emite os chunks.
    const drainThenEmit = (chunks: unknown[]) =>
      toUIMessageStream.mockImplementation(
        (events: AsyncIterable<unknown>) =>
          new ReadableStream({
            async start(controller) {
              // Drenar é o ponto: o tapRoute é lazy e só roda quando o
              // adapter consome. Os chunks de texto vêm da lista abaixo.
              for await (const event of events) {
                void event;
              }
              for (const chunk of chunks) controller.enqueue(chunk);
              controller.close();
            },
          }),
      );

    const graphEventsOf = (events: unknown[]) => {
      graphStreamEvents.mockImplementation(async function* () {
        for (const event of events) yield event;
      });
    };

    const routerEnd = (route: AgentRoute) => ({
      event: 'on_chain_end',
      name: 'router',
      data: { output: { route } },
    });

    it('emite o chunk data-route antes do texto e persiste a rota', async () => {
      graphEventsOf([routerEnd(AgentRoute.SALES)]);
      drainThenEmit([
        { type: 'text-start', id: 'run-1' },
        { type: 'text-delta', id: 'run-1', delta: 'ok' },
        { type: 'text-end', id: 'run-1' },
      ]);

      const service = buildService();
      const result = await service.streamChat('biz-1', 'conv-1', [
        buildUserMessage('vendi 5 coxinhas'),
      ]);
      const chunks = await readAllChunks(result);

      expect(chunks[0]).toEqual({
        type: 'data-route',
        data: { route: AgentRoute.SALES },
      });
      // Uma vez só, por mais chunks que passem depois dela.
      expect(
        chunks.filter((c) => (c as { type?: string }).type === 'data-route'),
      ).toHaveLength(1);

      expect(conversationsService.appendMessage).toHaveBeenNthCalledWith(
        2,
        'biz-1',
        'conv-1',
        MessageRole.ASSISTANT,
        'ok',
        { toolCalls: null, route: AgentRoute.SALES },
      );
    });

    it('não emite carimbo de rota quando o router não decidiu', async () => {
      graphEventsOf([{ event: 'on_chat_model_stream', name: 'modelo' }]);
      drainThenEmit([
        { type: 'text-start', id: 'run-1' },
        { type: 'text-delta', id: 'run-1', delta: 'ok' },
        { type: 'text-end', id: 'run-1' },
      ]);

      const service = buildService();
      const result = await service.streamChat('biz-1', 'conv-1', [
        buildUserMessage('oi'),
      ]);
      const chunks = await readAllChunks(result);

      expect(
        chunks.some((c) => (c as { type?: string }).type === 'data-route'),
      ).toBe(false);
    });
  });

  describe('observabilidade de chamadas de LLM', () => {
    const graphEventsOf = (events: unknown[]) => {
      graphStreamEvents.mockImplementation(async function* () {
        for (const event of events) yield event;
      });
    };

    const drainThenEmit = (chunks: unknown[]) =>
      toUIMessageStream.mockImplementation(
        (events: AsyncIterable<unknown>) =>
          new ReadableStream({
            async start(controller) {
              for await (const event of events) {
                void event;
              }
              for (const chunk of chunks) controller.enqueue(chunk);
              controller.close();
            },
          }),
      );

    // Achado da revisão: metadata.langgraph_node SEMPRE vem "agent" para os
    // especialistas de domínio — é o nome do nó interno do subgrafo ReAct
    // (specialist-graph.factory.ts), não a rota. O LangGraph reseta essa
    // chave a cada nível de subgrafo (merge raso de config), então "finance"
    // como fixture aqui seria um cenário que nunca acontece de verdade.
    it('loga nó, modelo, latência, tokens, rota e conversa de cada chamada de LLM', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      graphEventsOf([
        {
          event: 'on_chain_end',
          name: 'router',
          data: { output: { route: AgentRoute.FINANCE } },
        },
        {
          event: 'on_chat_model_start',
          run_id: 'run-1',
          metadata: {
            langgraph_node: 'agent',
            ls_model_name: 'gemini-flash-latest',
          },
        },
        {
          event: 'on_chat_model_end',
          run_id: 'run-1',
          data: {
            output: {
              usage_metadata: { input_tokens: 120, output_tokens: 40 },
            },
          },
        },
      ]);
      drainThenEmit([
        { type: 'text-start', id: 'run-1' },
        { type: 'text-delta', id: 'run-1', delta: 'ok' },
        { type: 'text-end', id: 'run-1' },
      ]);

      const service = buildService();
      const result = await service.streamChat('biz-1', 'conv-1', [
        buildUserMessage('quanto vendi esse mês?'),
      ]);
      await readAllChunks(result);

      const call = logSpy.mock.calls.find((args) =>
        String(args[0]).includes('llm_call'),
      );
      expect(call).toBeDefined();
      const parsed = JSON.parse(call![0] as string) as Record<string, unknown>;
      // "no" continua "agent" (é o nome real do nó) — quem identifica o
      // especialista é "rota", cruzada da mesma variável que o carimbo de
      // rota já usa (route só fica disponível depois que o router decide,
      // e isso sempre acontece antes de qualquer chamada de especialista).
      expect(parsed).toEqual({
        evento: 'llm_call',
        no: 'agent',
        rota: AgentRoute.FINANCE,
        conversationId: 'conv-1',
        modelo: 'gemini-flash-latest',
        latenciaMs: expect.any(Number),
        tokensEntrada: 120,
        tokensSaida: 40,
      });
    });
  });

  it('acumula o texto do stream e persiste a resposta do assistente só depois que o stream termina', async () => {
    const service = buildService();
    const messages = [buildUserMessage('oi')];

    const result = await service.streamChat('biz-1', 'conv-1', messages);

    // Antes do stream terminar de ser consumido, nada além da mensagem do
    // usuário deve ter sido persistido — a resposta do assistente só é
    // conhecida (e gravada) no fechamento do stream.
    expect(conversationsService.appendMessage).toHaveBeenCalledTimes(1);

    await readAllChunks(result);

    expect(conversationsService.appendMessage).toHaveBeenCalledTimes(2);
    expect(conversationsService.appendMessage).toHaveBeenNthCalledWith(
      2,
      'biz-1',
      'conv-1',
      MessageRole.ASSISTANT,
      'Resposta final',
      // Turno sem tool e sem rota (o fake não emite evento de router) não
      // grava rastro nenhum.
      { toolCalls: null, route: null },
    );
  });

  it('sanitiza o texto de erro antes de repassar ao cliente, loga o erro real e não persiste resposta truncada', async () => {
    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation();
    toUIMessageStream.mockReturnValue(
      streamOf([
        { type: 'text-start', id: 'run-1' },
        { type: 'text-delta', id: 'run-1', delta: 'Resposta parc' },
        {
          type: 'error',
          errorText:
            '[GoogleGenerativeAI Error]: 404 Not Found — detalhe interno do provedor',
        },
      ]),
    );

    const service = buildService();
    const messages = [buildUserMessage('oi')];

    const result = await service.streamChat('biz-1', 'conv-1', messages);
    const chunks = await readAllChunks(result);

    expect(chunks).toContainEqual({
      type: 'error',
      errorText: 'Ocorreu um erro ao processar sua mensagem.',
    });
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      '[GoogleGenerativeAI Error]: 404 Not Found — detalhe interno do provedor',
    );

    // Só a mensagem do usuário foi persistida — a resposta truncada
    // ("Resposta parc") do assistente NÃO deve ser gravada como se fosse
    // completa.
    expect(conversationsService.appendMessage).toHaveBeenCalledTimes(1);
    expect(conversationsService.appendMessage).toHaveBeenCalledWith(
      'biz-1',
      'conv-1',
      MessageRole.USER,
      'oi',
    );

    loggerErrorSpy.mockRestore();
  });

  it('persiste o rastro das tools do turno junto da resposta do assistente', async () => {
    // É o que permite os carimbos voltarem depois de um F5: sem isso, o
    // histórico recarrega só com texto e as tools executadas somem da tela.
    //
    // O rastro vem dos EVENTOS DO GRAFO, não dos chunks do adapter. Uma
    // versão anterior lia os chunks e escutava "tool-input-available", que o
    // adapter nunca emite no caminho streamEvents — nada era persistido e
    // nenhum teste falhava, porque o próprio teste inventava o chunk.
    graphStreamEvents.mockImplementation(async function* () {
      yield {
        event: 'on_tool_start',
        name: 'registrarVenda',
        run_id: 'run-1',
        data: { input: { input: '{"itens":[{"produtoId":"p1"}]}' } },
      };
      yield {
        event: 'on_tool_end',
        run_id: 'run-1',
        // Formato real em runtime: instância viva de ToolMessage, cujo
        // content é a serialização do retorno da tool.
        data: { output: { content: JSON.stringify({ total: 32.5 }) } },
      };
    });
    toUIMessageStream.mockImplementation(
      (events: AsyncIterable<unknown>) =>
        new ReadableStream({
          async start(controller) {
            for await (const event of events) {
              void event;
            }
            controller.enqueue({
              type: 'text-delta',
              delta: 'Venda registrada.',
            });
            controller.close();
          },
        }),
    );

    const service = buildService();
    const result = await service.streamChat('biz-1', 'conv-1', [
      buildUserMessage('vendi 5 coxinhas'),
    ]);
    await readAllChunks(result);

    expect(conversationsService.appendMessage).toHaveBeenNthCalledWith(
      2,
      'biz-1',
      'conv-1',
      MessageRole.ASSISTANT,
      'Venda registrada.',
      {
        toolCalls: [
          expect.objectContaining({
            toolCallId: 'run-1',
            toolName: 'registrarVenda',
            input: { itens: [{ produtoId: 'p1' }] },
            // O output persistido é o já normalizado (objeto de negócio),
            // não o wire format cru do LangChain.
            output: { total: 32.5 },
          }),
        ],
        route: null,
      },
    );
  });

  it('desembrulha o output bruto do LangChain nos chunks de tool-output-available antes de repassar ao cliente', async () => {
    toUIMessageStream.mockReturnValue(
      streamOf([
        {
          type: 'tool-output-available',
          toolCallId: 'call-1',
          output: {
            lc: 1,
            type: 'constructor',
            id: ['langchain_core', 'messages', 'ToolMessage'],
            kwargs: {
              status: 'success',
              content: JSON.stringify({ total: 32.5, paymentType: 'PIX' }),
            },
          },
        },
      ]),
    );

    const service = buildService();
    const messages = [buildUserMessage('vendi 5 coxinhas no pix')];

    const result = await service.streamChat('biz-1', 'conv-1', messages);
    const chunks = await readAllChunks(result);

    expect(chunks).toContainEqual({
      type: 'tool-output-available',
      toolCallId: 'call-1',
      output: { total: 32.5, paymentType: 'PIX' },
    });
  });
});
