import { AgentRoute, Message, MessageRole } from '@prisma/client';
import { toUIMessages } from './message.mapper';

function buildMessage(overrides: Partial<Message>): Message {
  return {
    id: 'msg-1',
    conversationId: 'conv-1',
    role: MessageRole.USER,
    content: 'oi',
    toolCalls: null,
    route: null,
    createdAt: new Date('2026-07-27T10:00:00Z'),
    ...overrides,
  } as Message;
}

describe('toUIMessages', () => {
  it('converte mensagem do usuário preservando o id persistido', () => {
    const result = toUIMessages([
      buildMessage({ id: 'msg-1', role: MessageRole.USER, content: 'oi' }),
    ]);

    // O id vem do banco (não é gerado na hora): é a key estável que o React
    // usa, e precisa sobreviver a um F5.
    expect(result).toEqual([
      { id: 'msg-1', role: 'user', parts: [{ type: 'text', text: 'oi' }] },
    ]);
  });

  it('mapeia ASSISTANT para o papel assistant do protocolo de UI', () => {
    const result = toUIMessages([
      buildMessage({
        id: 'msg-2',
        role: MessageRole.ASSISTANT,
        content: 'olá!',
      }),
    ]);

    expect(result[0].role).toBe('assistant');
    expect(result[0].parts).toEqual([{ type: 'text', text: 'olá!' }]);
  });

  it('preserva a ordem recebida', () => {
    const result = toUIMessages([
      buildMessage({
        id: 'msg-1',
        role: MessageRole.USER,
        content: 'primeira',
      }),
      buildMessage({
        id: 'msg-2',
        role: MessageRole.ASSISTANT,
        content: 'segunda',
      }),
    ]);

    expect(result.map((message) => message.id)).toEqual(['msg-1', 'msg-2']);
  });

  it('devolve lista vazia para conversa sem mensagens', () => {
    expect(toUIMessages([])).toEqual([]);
  });

  it('reconstrói os carimbos das tools executadas no turno', () => {
    // Sem isso, recarregar a página traz a conversa de volta só com texto e
    // os carimbos somem — a prova visual de que o agente consultou dados
    // reais desaparece.
    const [message] = toUIMessages([
      buildMessage({
        id: 'msg-1',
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
      }),
    ]);

    expect(message.parts).toEqual([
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

  it('reconstrói o carimbo de erro quando a tool falhou', () => {
    const [message] = toUIMessages([
      buildMessage({
        role: MessageRole.ASSISTANT,
        content: 'Não consegui registrar.',
        toolCalls: [
          {
            toolCallId: 'call-1',
            toolName: 'registrarVenda',
            input: {},
            errorText: 'Estoque insuficiente',
          },
        ],
      }),
    ]);

    expect(message.parts[0]).toEqual({
      type: 'dynamic-tool',
      toolName: 'registrarVenda',
      toolCallId: 'call-1',
      state: 'output-error',
      input: {},
      errorText: 'Estoque insuficiente',
    });
  });

  // O carimbo de rota tem que voltar depois de um F5, igual ao das tools.
  it('reconstrói o carimbo de rota e o coloca antes de tudo', () => {
    const [message] = toUIMessages([
      buildMessage({
        role: MessageRole.ASSISTANT,
        content: 'Você gastou R$ 200.',
        route: AgentRoute.FINANCE,
        toolCalls: [
          {
            toolCallId: 'call-1',
            toolName: 'consultarIndicadores',
            input: {},
            output: {},
          },
        ] as never,
      }),
    ]);

    // Ordem da conversa ao vivo: quem atendeu, o que executou, o que disse.
    expect(message.parts.map((p) => p.type)).toEqual([
      'data-route',
      'dynamic-tool',
      'text',
    ]);
    expect(message.parts[0]).toEqual({
      type: 'data-route',
      data: { route: AgentRoute.FINANCE },
    });
  });

  // Todo o histórico anterior à Fase 4 tem route nulo e não pode ganhar um
  // carimbo inventado.
  it('não inventa carimbo de rota em mensagem sem rota persistida', () => {
    const [message] = toUIMessages([
      buildMessage({
        role: MessageRole.ASSISTANT,
        content: 'resposta antiga',
        route: null,
      }),
    ]);

    expect(message.parts).toEqual([{ type: 'text', text: 'resposta antiga' }]);
  });

  it('ignora toolCalls em formato inesperado, mantendo o texto', () => {
    // A coluna é Json livre: dado antigo ou corrompido não pode derrubar o
    // carregamento do histórico inteiro.
    const [message] = toUIMessages([
      buildMessage({
        role: MessageRole.ASSISTANT,
        content: 'texto',
        toolCalls: { formato: 'inesperado' } as never,
      }),
    ]);

    expect(message.parts).toEqual([{ type: 'text', text: 'texto' }]);
  });
});
