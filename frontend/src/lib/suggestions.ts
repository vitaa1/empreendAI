import { getApiUrl, getToken } from './auth';

// Espelha o SuggestionDto do backend. O `prompt` vem pronto de lá: o clique
// no card manda esse texto ao agente sem o cliente montar frase nenhuma —
// a regra de negócio (inclusive qual pergunta faz sentido) é do Service.
export interface Suggestion {
  type: string;
  title: string;
  description: string;
  prompt: string;
}

export async function loadSuggestions(): Promise<Suggestion[]> {
  const token = getToken();
  const url = `${getApiUrl()}/api/v1/suggestions`;

  try {
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      // Sugestão é enfeite: falha aqui não pode impedir o usuário de
      // conversar nem disparar redirecionamento — a sessão já é tratada no
      // carregamento da conversa e no envio de mensagem.
      return [];
    }
    return (await response.json()) as Suggestion[];
  } catch {
    return [];
  }
}
