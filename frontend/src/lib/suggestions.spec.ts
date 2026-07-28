import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSuggestions } from './suggestions';

describe('loadSuggestions', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    localStorage.setItem('empreendai:accessToken', 'token-fake');
  });

  it('devolve as sugestões do backend com o token da sessão', async () => {
    const suggestions = [
      {
        type: 'LOW_STOCK',
        title: 'Estoque acabando',
        description: 'Estoque baixo em: Coxinha.',
        prompt: 'Quais produtos estão com estoque baixo?',
      },
    ];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => suggestions,
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(loadSuggestions()).resolves.toEqual(suggestions);

    const [url, options] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(url).toContain('/api/v1/suggestions');
    expect(options.headers.Authorization).toBe('Bearer token-fake');
  });

  it('devolve lista vazia quando o backend recusa', async () => {
    // Sugestão é enfeite: uma falha aqui não pode impedir o usuário de
    // conversar, nem disparar redirecionamento (o chat já trata sessão).
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));

    await expect(loadSuggestions()).resolves.toEqual([]);
  });

  it('devolve lista vazia quando a rede falha', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    await expect(loadSuggestions()).resolves.toEqual([]);
  });
});
