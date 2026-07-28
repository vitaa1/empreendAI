import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConversationHistory } from './history';

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';

function mockFetch(response: Partial<Response> & { json?: () => unknown }) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('loadConversationHistory', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    localStorage.setItem('empreendai:accessToken', 'token-fake');
  });

  it('devolve as mensagens quando a conversa existe', async () => {
    const messages = [{ id: 'msg-1', role: 'user', parts: [{ type: 'text', text: 'oi' }] }];
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: async () => messages,
    });

    const result = await loadConversationHistory(CONVERSATION_ID);

    expect(result).toEqual({ action: 'loaded', messages });
    const [url, options] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(url).toContain(`/api/v1/agent/conversations/${CONVERSATION_ID}/messages`);
    expect(options.headers.Authorization).toBe('Bearer token-fake');
  });

  it('trata 404 como conversa ainda não persistida (começa vazia)', async () => {
    mockFetch({ ok: false, status: 404 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'empty',
    });
  });

  it('trata 403 como conversa de outro usuário e pede uma conversa nova', async () => {
    // Cenário real: usuário A conversa, faz logout, usuário B loga no mesmo
    // navegador. Sem isso, o id de A sobreviveria e TODA mensagem de B
    // falharia com 403, sem saída pela interface.
    mockFetch({ ok: false, status: 403 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'reset',
    });
  });

  it('trata 401 como sessão inválida', async () => {
    mockFetch({ ok: false, status: 401 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'login',
    });
  });

  it('degrada para conversa vazia quando o backend falha', async () => {
    // Backend fora não pode travar a tela: o usuário ainda vê o chat, e a
    // primeira mensagem é que vai revelar o erro.
    mockFetch({ ok: false, status: 500 });

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'empty',
    });
  });

  it('degrada para conversa vazia quando a rede falha', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    await expect(loadConversationHistory(CONVERSATION_ID)).resolves.toEqual({
      action: 'empty',
    });
  });
});
