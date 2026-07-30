import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearToken, getApiUrl, getToken, saveToken } from './auth';

const TOKEN_KEY = 'empreendai:accessToken';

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
