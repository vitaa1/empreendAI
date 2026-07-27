// Identidade da conversa corrente, separada de auth.ts de propósito: são
// responsabilidades distintas (sessão do usuário x conversa aberta), e o
// logout precisa limpar as duas — se o id da conversa sobrevivesse à troca
// de usuário, o próximo login receberia 403 em toda mensagem.
const CONVERSATION_KEY = 'empreendai:conversationId';

export function getConversationId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(CONVERSATION_KEY);
}

export function clearConversationId(): void {
  localStorage.removeItem(CONVERSATION_KEY);
}

// Gera e persiste uma conversa nova. O backend exige UUID v4
// (ChatRequestDto), então não serve o id curto que o useChat geraria
// sozinho.
export function startConversation(): string {
  const id = crypto.randomUUID();
  localStorage.setItem(CONVERSATION_KEY, id);
  return id;
}

export function getOrStartConversation(): string {
  return getConversationId() ?? startConversation();
}
