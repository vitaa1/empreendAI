import { Message, MessageRole } from '@prisma/client';
import { toUIMessages } from './message.mapper';

function buildMessage(overrides: Partial<Message>): Message {
  return {
    id: 'msg-1',
    conversationId: 'conv-1',
    role: MessageRole.USER,
    content: 'oi',
    toolCalls: null,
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
});
