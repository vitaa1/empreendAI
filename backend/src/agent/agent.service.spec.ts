import { BadRequestException, Logger } from '@nestjs/common';
import { MessageRole } from '@prisma/client';
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };
import { ConversationsService } from './conversations/conversations.service';
import { ToolsProvider } from './tools/tools.provider';
import { SpecialistGraphFactory } from './graph/specialist-graph.factory';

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
  let toolsProvider: jest.Mocked<Pick<ToolsProvider, 'build'>>;
  let graphStreamEvents: jest.Mock;
  let graphFactory: jest.Mocked<Pick<SpecialistGraphFactory, 'build'>>;

  beforeEach(() => {
    jest.clearAllMocks();

    conversationsService = {
      ensureConversation: jest.fn().mockResolvedValue(undefined),
      loadHistory: jest.fn().mockResolvedValue([]),
      appendMessage: jest.fn().mockResolvedValue(undefined),
    };
    toolsProvider = { build: jest.fn().mockResolvedValue(['fake-tool']) };
    graphStreamEvents = jest.fn().mockReturnValue('fake-graph-stream');
    graphFactory = {
      build: jest.fn().mockReturnValue({ streamEvents: graphStreamEvents }),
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
      toolsProvider as unknown as ToolsProvider,
      graphFactory as unknown as SpecialistGraphFactory,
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

    // O prompt deixou de ser prepondido ao estado e passou a ser argumento
    // da fábrica do subgrafo — no multiagente ele depende da rota, decidida
    // só dentro do grafo. O conteúdo continua sendo verificado, agora no
    // lugar novo.
    const [toolsArg, promptArg] = graphFactory.build.mock.calls[0] as [
      unknown,
      string,
    ];
    expect(toolsArg).toEqual(['fake-tool']);
    expect(promptArg).toContain('microempreendedores');

    // O estado leva só a conversa real; nenhuma SystemMessage nele.
    expect(graphStreamEvents).toHaveBeenCalledWith(
      { messages: ['fake-human-message'] },
      { version: 'v2', configurable: { businessId: 'biz-1' } },
    );
    expect(toUIMessageStream).toHaveBeenCalledWith('fake-graph-stream');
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
      // null: turno sem tool nenhuma não grava rastro.
      null,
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
    toUIMessageStream.mockReturnValue(
      streamOf([
        {
          type: 'tool-input-available',
          toolCallId: 'call-1',
          toolName: 'registrarVenda',
          input: { itens: [{ produtoId: 'p1', quantidade: 5 }] },
        },
        {
          type: 'tool-output-available',
          toolCallId: 'call-1',
          // Formato real em runtime: instância viva de ToolMessage, cujo
          // content é a serialização do retorno da tool.
          output: { content: JSON.stringify({ total: 32.5 }) },
        },
        { type: 'text-delta', delta: 'Venda registrada.' },
      ]),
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
      [
        expect.objectContaining({
          toolCallId: 'call-1',
          toolName: 'registrarVenda',
          // O output persistido é o já normalizado (objeto de negócio), não
          // o wire format cru do LangChain.
          output: { total: 32.5 },
        }),
      ],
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
