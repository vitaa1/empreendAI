// Mesma ideia do HistoryOutcome: traduzir a falha em um comando explícito,
// testável, em vez de espalhar `if (status === ...)` dentro do componente.
// Quem executa a ação é a página (dona do id da conversa), não a UI do chat.
export type ChatErrorAction = 'login' | 'reset' | 'ignore';

// O HttpChatTransport lança `new Error(corpoDaResposta)` quando a resposta
// não é 2xx — o corpo de erro do NestJS é `{"statusCode":401,...}`.
export function resolveChatError(error: Error): ChatErrorAction {
  let statusCode: number | null = null;
  try {
    statusCode = (JSON.parse(error.message) as { statusCode?: number }).statusCode ?? null;
  } catch {
    // Erro de rede/stream não traz corpo JSON: nada a recuperar, a UI já
    // mostra a mensagem de falha.
    return 'ignore';
  }

  if (statusCode === 401) return 'login';
  // Conversa de outro usuário (troca de login no mesmo navegador): precisa
  // de uma conversa nova, senão toda mensagem seguinte falha igual.
  if (statusCode === 403) return 'reset';
  return 'ignore';
}
