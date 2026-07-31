import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authFetch } from './auth-fetch';
import { loadConversationHistory } from './history';

vi.mock('./auth-fetch', () => ({ authFetch: vi.fn() }));

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const mockedAuthFetch = vi.mocked(authFetch);

function mockResponse(response: Partial<Response> & { json?: () => unknown }) {
  mockedAuthFetch.mockResolvedValue(response as Response);
}

describe('loadConversationHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('devolve as mensagens quando a conversa existe', async () => {
    const messages = [{ id: 'msg-1', role: 'user', parts: [{ type: 'text', text: 'oi' }] }];
    mockResponse({ ok: true, status: 200, json: async () => messages });

    const result = await loadConversationHistory(CONVERSATION_ID);

    expect(result).toEqual({ action: 'loaded', messages });
    expect(mockedAuthFetch).toHaveBeenCalledWith(
      expect.stringContaining(`/api/v1/agent/conversations/${CONVERSATION_ID}/messages`),
    );
  });

  it('trata 404 como conversa ainda não persistida (começa vazia)', async () => {
    mockResponse({ ok: false, status: 404 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'empty',
    });
  });

  it('trata 403 como conversa de outro usuário e pede uma conversa nova', async () => {
    // Cenário real: usuário A conversa, faz logout, usuário B loga no mesmo
    // navegador. Sem isso, o id de A sobreviveria e TODA mensagem de B
    // falharia com 403, sem saída pela interface.
    mockResponse({ ok: false, status: 403 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'reset',
    });
  });

  it('trata 401 como sessão inválida (authFetch já tentou renovar e não conseguiu)', async () => {
    mockResponse({ ok: false, status: 401 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'login',
    });
  });

  it('degrada para conversa vazia quando o backend falha', async () => {
    // Backend fora não pode travar a tela: o usuário ainda vê o chat, e a
    // primeira mensagem é que vai revelar o erro.
    mockResponse({ ok: false, status: 500 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'empty',
    });
  });

  it('degrada para conversa vazia quando a rede falha', async () => {
    mockedAuthFetch.mockRejectedValue(new Error('offline'));

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'empty',
    });
  });
});
