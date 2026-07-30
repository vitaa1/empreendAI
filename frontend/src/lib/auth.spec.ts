import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearToken,
  clearUserId,
  getApiUrl,
  getToken,
  getUserId,
  login,
  logout,
  saveToken,
  saveUserId,
} from './auth';

const TOKEN_KEY = 'empreendai:accessToken';
const USER_ID_KEY = 'empreendai:userId';

function mockFetch(response: Partial<Response> & { json?: () => unknown }) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('auth storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('devolve null quando não há token salvo', () => {
    expect(getToken()).toBeNull();
  });

  it('saveToken persiste e getToken devolve o mesmo valor', () => {
    saveToken('token-fake');

    expect(getToken()).toBe('token-fake');
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-fake');
  });

  it('clearToken apaga o token salvo', () => {
    saveToken('token-fake');

    clearToken();

    expect(getToken()).toBeNull();
  });
});

describe('getApiUrl', () => {
  const original = process.env.NEXT_PUBLIC_API_URL;

  afterEach(() => {
    process.env.NEXT_PUBLIC_API_URL = original;
  });

  it('devolve a URL configurada', () => {
    expect(getApiUrl()).toBe('http://localhost:3333');
  });

  it('lança quando a variável de ambiente não está configurada', () => {
    delete process.env.NEXT_PUBLIC_API_URL;

    expect(() => getApiUrl()).toThrow('NEXT_PUBLIC_API_URL não está configurada');
  });
});

describe('userId storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('devolve null quando não há userId salvo', () => {
    expect(getUserId()).toBeNull();
  });

  it('saveUserId persiste e getUserId devolve o mesmo valor', () => {
    saveUserId('user-1');

    expect(getUserId()).toBe('user-1');
    expect(localStorage.getItem(USER_ID_KEY)).toBe('user-1');
  });

  it('clearUserId apaga o userId salvo', () => {
    saveUserId('user-1');

    clearUserId();

    expect(getUserId()).toBeNull();
  });
});

describe('login', () => {
  const user = {
    id: 'user-1',
    email: 'dono@negocio.com',
    name: 'Dono',
    business: { id: 'biz-1', name: 'Loja' },
  };

  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('login bem-sucedido salva o token e o userId, e devolve o usuário', async () => {
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ accessToken: 'token-novo', user }),
    });

    const result = await login('dono@negocio.com', 'senha-correta');

    expect(result).toEqual({ ok: true, user });
    expect(getToken()).toBe('token-novo');
    expect(getUserId()).toBe('user-1');

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/v1/auth/login');
    expect(options.credentials).toBe('include');
    expect(JSON.parse(options.body as string)).toEqual({
      email: 'dono@negocio.com',
      password: 'senha-correta',
    });
  });

  it('credenciais inválidas (401) não salvam nada', async () => {
    mockFetch({ ok: false, status: 401 });

    const result = await login('dono@negocio.com', 'senha-errada');

    expect(result).toEqual({ ok: false, error: 'invalid_credentials' });
    expect(getToken()).toBeNull();
    expect(getUserId()).toBeNull();
  });

  it('erro inesperado do servidor devolve server_error', async () => {
    mockFetch({ ok: false, status: 500 });

    const result = await login('dono@negocio.com', 'senha-correta');

    expect(result).toEqual({ ok: false, error: 'server_error' });
  });

  it('falha de rede devolve network_error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    const result = await login('dono@negocio.com', 'senha-correta');

    expect(result).toEqual({ ok: false, error: 'network_error' });
  });
});

describe('logout', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    saveToken('token-atual');
    saveUserId('user-1');
  });

  it('chama /auth/logout com o Bearer e limpa a sessão local', async () => {
    const fetchMock = mockFetch({ ok: true, status: 204 });

    await logout();

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/v1/auth/logout');
    expect(options.credentials).toBe('include');
    expect((options.headers as Record<string, string>).Authorization).toBe('Bearer token-atual');
    expect(getToken()).toBeNull();
    expect(getUserId()).toBeNull();
  });

  it('limpa a sessão local mesmo se a chamada ao servidor falhar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    await logout();

    expect(getToken()).toBeNull();
    expect(getUserId()).toBeNull();
  });
});
