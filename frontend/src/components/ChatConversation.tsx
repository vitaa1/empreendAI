'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, isDataUIPart, isDynamicToolUIPart } from 'ai';
import ReactMarkdown from 'react-markdown';
import { getApiUrl, logout } from '@/lib/auth';
import { authFetch } from '@/lib/auth-fetch';
import { resolveChatError } from '@/lib/chat-error';
import { loadSuggestions, type Suggestion } from '@/lib/suggestions';
import { StampBadge } from '@/components/StampBadge';
import { RouteBadge } from '@/components/RouteBadge';
import { SuggestionCards } from '@/components/SuggestionCards';
import type { ChatUIMessage } from '@/lib/chat-message';

const noSubscription = () => () => {};

// Data só existe no cliente (o servidor não tem como saber o "agora" do
// carimbo sem divergir na hidratação) — useSyncExternalStore com um
// getServerSnapshot diferente é o jeito correto de expressar isso, sem
// precisar de setState num efeito (que causaria uma renderização em cascata
// evitável).
function useMountedDate(): Date | null {
  const ref = useRef<Date | null>(null);
  return useSyncExternalStore(
    noSubscription,
    () => (ref.current ??= new Date()),
    () => null,
  );
}

interface ChatConversationProps {
  conversationId: string;
  initialMessages: ChatUIMessage[];
  // A recuperação mora na página: é ela que troca o id e força a
  // remontagem. Daqui só se sinaliza o que aconteceu.
  onConversationReset: () => void;
  onSessionExpired: () => void;
}

export function ChatConversation({
  conversationId,
  initialMessages,
  onConversationReset,
  onSessionExpired,
}: ChatConversationProps) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const now = useMountedDate();
  const bottomRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, error } = useChat<ChatUIMessage>({
    id: conversationId,
    // Lido só na construção do Chat — por isso a página só monta este
    // componente depois de ter o histórico em mãos.
    messages: initialMessages,
    transport: new DefaultChatTransport({
      api: `${getApiUrl()}/api/v1/agent/chat`,
      // authFetch anexa o Bearer e renova o access token sozinho num 401
      // antes de desistir — resolveChatError só vê 401 quando a sessão
      // de verdade expirou (o cookie de refresh também já não vale mais).
      fetch: authFetch,
    }),
    onError: (err) => {
      const action = resolveChatError(err);
      if (action === 'login') onSessionExpired();
      if (action === 'reset') onConversationReset();
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Só busca em conversa vazia: numa conversa em andamento os cards nem
  // aparecem, e a requisição seria desperdício.
  useEffect(() => {
    if (initialMessages.length > 0) return;
    let cancelled = false;
    void loadSuggestions().then((loaded) => {
      if (!cancelled) setSuggestions(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [initialMessages.length]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!input.trim()) return;
    void sendMessage({ text: input });
    setInput('');
  }

  // conversationId não é limpo aqui de propósito: a chave já é por usuário
  // (ver conversation.ts), então relogar o mesmo usuário retoma esta
  // conversa — não há mais o risco de outro usuário herdá-la.
  async function handleLogout() {
    await logout();
    router.push('/login');
  }

  const isBusy = status === 'submitted' || status === 'streaming';

  return (
    <main className="flex min-h-screen flex-col">
      <header className="flex items-baseline justify-between border-b border-dashed border-rule px-6 py-4">
        <div>
          <p className="font-display text-lg font-medium">empreendAI</p>
          <p className="text-xs text-ink/60">assistente financeiro</p>
        </div>
        <div className="flex items-center gap-4">
          <p className="font-display text-xs text-ink/60">
            {now &&
              `${now.toLocaleDateString('pt-BR')} ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="cursor-pointer border-2 border-ink px-3 py-1 font-display text-xs font-bold uppercase tracking-wide"
          >
            Sair
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        {messages.length === 0 && (
          <p className="text-sm text-ink/50">
            Pergunte sobre suas vendas ou registre uma venda, despesa ou receita — eu cuido do
            resto.
          </p>
        )}
        {messages.map((message, index) => {
          // Cada troca do usuário abre um turno novo (espaço maior acima —
          // proximidade). A resposta do assistente que segue fica colada
          // (espaço curto), lida como parte do mesmo turno.
          const topGap = index === 0 ? '' : message.role === 'user' ? 'mt-6' : 'mt-2';
          return (
            <div
              key={message.id}
              className={`flex ${topGap} ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={
                  message.role === 'user'
                    ? 'max-w-[75%] bg-ink px-4 py-2 text-paper'
                    : 'max-w-[75%] space-y-2 border-2 border-rule bg-white/40 px-4 py-3'
                }
              >
                {message.parts.map((part, partIndex) => {
                  if (part.type === 'text') {
                    return (
                      <div
                        key={partIndex}
                        className="space-y-2 text-sm leading-relaxed [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                      >
                        <ReactMarkdown>{part.text}</ReactMarkdown>
                      </div>
                    );
                  }
                  if (isDataUIPart(part) && part.type === 'data-route') {
                    return <RouteBadge key={partIndex} route={part.data.route} />;
                  }
                  if (isDynamicToolUIPart(part)) {
                    // O carimbo é inline-flex (largura no tamanho do
                    // conteúdo); um wrapper de bloco garante que dois
                    // carimbos no mesmo turno empilhem em vez de colar lado
                    // a lado na mesma linha.
                    return (
                      <div key={partIndex}>
                        <StampBadge part={part} />
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          );
        })}
        {isBusy && <p className="mt-2 text-xs text-ink/40">respondendo…</p>}
        {error && (
          <p className="mt-2 text-sm text-debito">Não foi possível processar sua mensagem.</p>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Só na conversa em branco: depois da primeira mensagem o assunto
          é outro, e o card viraria ruído. */}
      {messages.length === 0 && (
        <SuggestionCards
          suggestions={suggestions}
          onSelect={(prompt) => void sendMessage({ text: prompt })}
        />
      )}

      <form
        onSubmit={handleSubmit}
        className="flex gap-2 border-t border-dashed border-rule px-6 py-4"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Vendi 5 coxinhas no pix…"
          className="flex-1 border border-rule bg-white/40 px-3 py-2 text-sm outline-none focus:border-ink"
          disabled={isBusy}
        />
        <button
          type="submit"
          disabled={isBusy || !input.trim()}
          className="cursor-pointer border-2 border-ink px-4 py-2 font-display text-sm font-bold uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-40"
        >
          Enviar
        </button>
      </form>
    </main>
  );
}
