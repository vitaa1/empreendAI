import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearConversationId,
  getConversationId,
  getOrStartConversation,
  startConversation,
} from './conversation';

const KEY = 'empreendai:conversationId';

describe('conversation storage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('devolve null quando não há conversa salva', () => {
    expect(getConversationId()).toBeNull();
  });

  it('startConversation gera um UUID e persiste', () => {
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

  it('clearConversationId apaga a conversa salva', () => {
    startConversation();

    clearConversationId();

    expect(getConversationId()).toBeNull();
  });
});
