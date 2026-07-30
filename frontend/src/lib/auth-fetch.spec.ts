import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authFetch } from './auth-fetch';

const TOKEN_KEY = 'empreendai:accessToken';

function jsonResponse(status: number, body: unknown = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('authFetch', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('anexa o Bearer do token salvo na requisição', async () => {
    localStorage.setItem(TOKEN_KEY, 'token-atual');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200));
    vi.stubGlobal('fetch', fetchMock);

    await authFetch('/api/v1/qualquer-coisa');

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((options.headers as Record<string, string>).Authorization).toBe('Bearer token-atual');
  });

  it('não mexe na requisição quando a resposta não é 401', async () => {
    localStorage.setItem(TOKEN_KEY, 'token-atual');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await authFetch('/api/v1/qualquer-coisa');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
  });

  it('no 401, renova o access token via /auth/refresh e repete a requisição uma vez', async () => {
    localStorage.setItem(TOKEN_KEY, 'token-expirado');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401)) // requisição original
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'token-novo' })) // /auth/refresh
      .mockResolvedValueOnce(jsonResponse(200, { dados: 'ok' })); // repetição
    vi.stubGlobal('fetch', fetchMock);

    const response = await authFetch('/api/v1/qualquer-coisa');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const refreshCall = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(refreshCall[0]).toContain('/api/v1/auth/refresh');
    expect(refreshCall[1].credentials).toBe('include');
    const retryCall = fetchMock.mock.calls[2] as [string, RequestInit];
    expect((retryCall[1].headers as Record<string, string>).Authorization).toBe(
      'Bearer token-novo',
    );
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-novo');
    expect(await response.json()).toEqual({ dados: 'ok' });
  });

  it('quando o refresh falha, limpa o token e devolve o 401 original sem repetir', async () => {
    localStorage.setItem(TOKEN_KEY, 'token-expirado');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(401)); // /auth/refresh também falha
    vi.stubGlobal('fetch', fetchMock);

    const response = await authFetch('/api/v1/qualquer-coisa');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(response.status).toBe(401);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('nunca entra em loop: se a repetição também vier 401, devolve esse 401 sem tentar de novo', async () => {
    localStorage.setItem(TOKEN_KEY, 'token-expirado');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401)) // original
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'token-novo' })) // refresh ok
      .mockResolvedValueOnce(jsonResponse(401)); // repetição falha de novo
    vi.stubGlobal('fetch', fetchMock);

    const response = await authFetch('/api/v1/qualquer-coisa');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(response.status).toBe(401);
  });

  it('trata falha de rede no refresh como refresh malsucedido', async () => {
    localStorage.setItem(TOKEN_KEY, 'token-expirado');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401))
      .mockRejectedValueOnce(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);

    const response = await authFetch('/api/v1/qualquer-coisa');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(response.status).toBe(401);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});
