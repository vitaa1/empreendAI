import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveUserId } from './auth';
import { getConversationId, getOrStartConversation, startConversation } from './conversation';

const USER_ID = 'user-1';
const KEY = `empreendai:conversationId:${USER_ID}`;

describe('conversation storage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    saveUserId(USER_ID);
  });

  it('devolve null quando não há conversa salva', () => {
    expect(getConversationId()).toBeNull();
  });

  it('startConversation gera um UUID e persiste na chave do usuário logado', () => {
    const id = startConversation();

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(localStorage.getItem(KEY)).toBe(id);
  });

  it('getOrStartConversation reaproveita a conversa existente', () => {
    const primeiro = startConversation();

    expect(getOrStartConversation()).toBe(primeiro);
  });

  it('getOrStartConversation cria uma conversa quando não há nenhuma', () => {
    const id = getOrStartConversation();

    expect(id).toEqual(expect.any(String));
    expect(localStorage.getItem(KEY)).toBe(id);
  });

  // A razão de existir da chave por usuário: sem isso, o usuário B herdaria
  // a conversa (e o 403 em toda mensagem) do usuário A que usou o mesmo
  // navegador antes.
  it('cada usuário tem sua própria conversa, mesmo no mesmo navegador', () => {
    const idDeA = startConversation();

    saveUserId('user-2');
    expect(getConversationId()).toBeNull();
    const idDeB = startConversation();

    expect(idDeB).not.toBe(idDeA);
    saveUserId(USER_ID);
    expect(getConversationId()).toBe(idDeA);
  });

  it('não persiste nada quando não há usuário logado', () => {
    localStorage.removeItem('empreendai:userId');

    expect(getConversationId()).toBeNull();
    const id = startConversation();

    expect(id).toEqual(expect.any(String));
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
