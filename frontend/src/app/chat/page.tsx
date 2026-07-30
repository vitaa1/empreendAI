'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ChatUIMessage } from '@/lib/chat-message';
import { clearToken, getToken } from '@/lib/auth';
import { getOrStartConversation, startConversation } from '@/lib/conversation';
import { loadConversationHistory } from '@/lib/history';
import { ChatConversation } from '@/components/ChatConversation';

interface LoadedConversation {
  id: string;
  messages: ChatUIMessage[];
}

// A página é o portão: resolve sessão, identidade da conversa e histórico
// antes de montar o chat. Isso existe porque o useChat só lê as mensagens
// iniciais na construção — montá-lo antes do histórico chegar deixaria a
// tela em branco depois de um F5, com o assistente citando algo invisível.
export default function ChatPage() {
  const router = useRouter();
  const [conversation, setConversation] = useState<LoadedConversation | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }

    // Evita aplicar o resultado se a página for desmontada no meio do
    // carregamento (navegação rápida, StrictMode em dev).
    let cancelled = false;

    void (async () => {
      const id = getOrStartConversation();
      const outcome = await loadConversationHistory(id);
      if (cancelled) return;

      if (outcome.action === 'login') {
        // conversationId é escopado por usuário — não precisa limpar aqui:
        // relogar o mesmo usuário retoma esta conversa de onde parou.
        clearToken();
        router.replace('/login');
        return;
      }
      if (outcome.action === 'reset') {
        setConversation({ id: startConversation(), messages: [] });
        return;
      }
      setConversation({
        id,
        messages: outcome.action === 'loaded' ? outcome.messages : [],
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // Trocar de conversa é responsabilidade daqui, não do chat: só este
  // componente controla a `key` que força a remontagem. Quando o chat
  // tentava resolver sozinho (router.refresh), nada acontecia — refresh
  // invalida cache de servidor e não reinicia Client Component, então a
  // tela seguia presa no id velho e todo envio continuava falhando.
  function handleConversationReset() {
    setConversation({ id: startConversation(), messages: [] });
  }

  function handleSessionExpired() {
    // Mesmo motivo do outro caminho de 401: a chave é por usuário, então
    // não há nada pra limpar aqui.
    clearToken();
    router.replace('/login');
  }

  if (!conversation) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="font-display text-sm text-ink/50">carregando conversa…</p>
      </main>
    );
  }

  // key força uma montagem limpa sempre que a conversa troca — o useChat
  // guarda o id internamente e não o revalida sozinho.
  return (
    <ChatConversation
      key={conversation.id}
      conversationId={conversation.id}
      initialMessages={conversation.messages}
      onConversationReset={handleConversationReset}
      onSessionExpired={handleSessionExpired}
    />
  );
}
