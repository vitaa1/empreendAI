import { BadRequestException } from '@nestjs/common';
import { MessageRole } from '@prisma/client';
import type { UIMessage } from 'ai';
import { ConversationsService } from './conversations/conversations.service';
import { ToolsProvider } from './tools/tools.provider';
import { AgentGraphFactory } from './graph/agent-graph.factory';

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
  let graphFactory: jest.Mocked<Pick<AgentGraphFactory, 'build'>>;

  beforeEach(() => {
    jest.clearAllMocks();

    conversationsService = {
      ensureConversation: jest.fn().mockResolvedValue(undefined),
      loadHistory: jest.fn().mockResolvedValue([]),
      appendMessage: jest.fn().mockResolvedValue(undefined),
    };
    toolsProvider = { build: jest.fn().mockReturnValue(['fake-tool']) };
    graphStreamEvents = jest.fn().mockReturnValue('fake-graph-stream');
    graphFactory = {
      build: jest.fn().mockReturnValue({ streamEvents: graphStreamEvents }),
    };

    toBaseMessages.mockResolvedValue(['fake-human-message']);
    toUIMessageStream.mockReturnValue('fake-ui-message-stream');
  });

  const buildService = () =>
    new AgentService(
      conversationsService as unknown as ConversationsService,
      toolsProvider as unknown as ToolsProvider,
      graphFactory as unknown as AgentGraphFactory,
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

  it('garante a conversa, persiste a mensagem do usuário e invoca o grafo com o businessId isolado', async () => {
    const service = buildService();
    const messages = [buildUserMessage('quanto vendi esse mês?')];

    const result = await service.streamChat('biz-1', 'conv-1', messages);

    expect(conversationsService.ensureConversation).toHaveBeenCalledWith(
      'biz-1',
      'conv-1',
    );
    expect(conversationsService.loadHistory).toHaveBeenCalledWith('conv-1');
    expect(conversationsService.appendMessage).toHaveBeenCalledWith(
      'conv-1',
      MessageRole.USER,
      'quanto vendi esse mês?',
    );

    expect(toBaseMessages).toHaveBeenCalledWith([messages[0]]);
    expect(graphFactory.build).toHaveBeenCalledWith(['fake-tool']);
    expect(graphStreamEvents).toHaveBeenCalledWith(
      { messages: ['fake-human-message'] },
      { version: 'v2', configurable: { businessId: 'biz-1' } },
    );
    expect(toUIMessageStream).toHaveBeenCalledWith(
      'fake-graph-stream',
      expect.objectContaining({ onFinal: expect.any(Function) }),
    );
    expect(result).toBe('fake-ui-message-stream');
  });

  it('persiste a resposta do assistente quando o stream termina (onFinal)', async () => {
    const service = buildService();
    const messages = [buildUserMessage('oi')];

    await service.streamChat('biz-1', 'conv-1', messages);

    const { onFinal } = toUIMessageStream.mock.calls[0][1] as {
      onFinal: (completion: string) => Promise<void>;
    };
    await onFinal('Resposta final do agente');

    expect(conversationsService.appendMessage).toHaveBeenCalledWith(
      'conv-1',
      MessageRole.ASSISTANT,
      'Resposta final do agente',
    );
  });
});
