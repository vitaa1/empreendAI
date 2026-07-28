import type { ChatUIMessage } from './chat-message';
import { getApiUrl, getToken } from './auth';

// Carregar histórico é responsabilidade própria (HTTP + tradução de status
// em ação), separada de conversation.ts (identidade da conversa) e auth.ts
// (sessão). O resultado é um comando explícito para a página, não um
// punhado de flags: cada status do backend tem uma reação distinta.
export type HistoryOutcome =
  | { action: 'loaded'; messages: ChatUIMessage[] }
  | { action: 'empty' }
  | { action: 'reset' }
  | { action: 'login' };

export async function loadConversationHistory(conversationId: string): Promise<HistoryOutcome> {
  const token = getToken();
  // Fora do try de propósito: getApiUrl() lança quando a variável de
  // ambiente não foi configurada, e isso é erro de deploy — engolir no
  // catch abaixo viraria "conversa vazia" silenciosa em toda a aplicação.
  // O try cobre só falha de rede, que é o que degrada graciosamente.
  const url = `${getApiUrl()}/api/v1/agent/conversations/${conversationId}/messages`;

  try {
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (response.ok) {
      return {
        action: 'loaded',
        messages: (await response.json()) as ChatUIMessage[],
      };
    }
    if (response.status === 401) {
      return { action: 'login' };
    }
    if (response.status === 403) {
      // Conversa de outro usuário (troca de login no mesmo navegador): sem
      // isso, o id herdado faria toda mensagem falhar com 403, sem saída
      // pela interface.
      return { action: 'reset' };
    }
    // 404 = conversa ainda não persistida (só existe no localStorage até a
    // primeira mensagem). Qualquer outro erro degrada igual: mostrar o chat
    // vazio é melhor que travar a tela.
    return { action: 'empty' };
  } catch {
    return { action: 'empty' };
  }
}
