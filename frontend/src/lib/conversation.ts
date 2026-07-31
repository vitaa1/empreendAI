import { getUserId } from './auth';

// Identidade da conversa corrente, separada de auth.ts de propósito: são
// responsabilidades distintas (sessão do usuário x conversa aberta).
//
// A chave é escopada por usuário (empreendai:conversationId:<userId>), não
// uma chave fixa — sem isso, o usuário B (mesmo navegador, depois de A
// deslogar ou a sessão de A expirar) herdaria o id de A e receberia 403 em
// toda mensagem. Com o escopo, logout e sessão expirada NÃO precisam mais
// limpar nada: cada usuário só enxerga a própria chave, e o mesmo usuário
// relogando sempre retoma de onde parou.
function conversationKey(userId: string): string {
  return `empreendai:conversationId:${userId}`;
}

export function getConversationId(): string | null {
  if (typeof window === 'undefined') return null;
  const userId = getUserId();
  if (!userId) return null;
  return localStorage.getItem(conversationKey(userId));
}

// Gera e persiste uma conversa nova. O backend exige UUID v4
// (ChatRequestDto), então não serve o id curto que o useChat geraria
// sozinho. Sem usuário logado não há chave pra persistir em — o id
// volta mesmo assim (chamado só depois do login em todo ponto de uso real).
export function startConversation(): string {
  const id = crypto.randomUUID();
  const userId = getUserId();
  if (userId) {
    localStorage.setItem(conversationKey(userId), id);
  }
  return id;
}

export function getOrStartConversation(): string {
  return getConversationId() ?? startConversation();
}
