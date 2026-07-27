import { describe, expect, it } from 'vitest';
import { resolveChatError } from './chat-error';

describe('resolveChatError', () => {
  it('pede novo login quando a sessão expirou (401)', () => {
    expect(resolveChatError(new Error('{"statusCode":401,"message":"Unauthorized"}'))).toBe(
      'login',
    );
  });

  it('pede conversa nova quando a conversa é de outro usuário (403)', () => {
    expect(resolveChatError(new Error('{"statusCode":403,"message":"Forbidden"}'))).toBe('reset');
  });

  it('ignora outros erros do backend', () => {
    expect(resolveChatError(new Error('{"statusCode":500}'))).toBe('ignore');
  });

  it('ignora erro sem corpo JSON (falha de rede ou de stream)', () => {
    expect(resolveChatError(new Error('network error'))).toBe('ignore');
  });
});
