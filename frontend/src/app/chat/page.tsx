'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, isDynamicToolUIPart } from 'ai';
import ReactMarkdown from 'react-markdown';
import { getApiUrl, getToken, clearToken } from '@/lib/auth';
import { StampBadge } from '@/components/StampBadge';

// HttpChatTransport lança `new Error(corpoDaResposta)` quando a resposta não
// é 2xx — o corpo de um 401 do NestJS é `{"statusCode":401,...}`. Usado para
// detectar token expirado/inválido em qualquer ponto do chat (não só no
// carregamento da página) e forçar um novo login.
function isUnauthorized(error: Error): boolean {
  try {
    return (JSON.parse(error.message) as { statusCode?: number }).statusCode === 401;
  } catch {
    return false;
  }
}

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

export default function ChatPage() {
  const router = useRouter();
  const [chatId] = useState(() => crypto.randomUUID());
  const [input, setInput] = useState('');
  const now = useMountedDate();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
    }
  }, [router]);

  const { messages, sendMessage, status, error } = useChat({
    id: chatId,
    transport: new DefaultChatTransport({
      api: `${getApiUrl()}/api/v1/agent/chat`,
      headers: (): Record<string, string> => {
        const token = getToken();
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
    }),
    onError: (err) => {
      if (isUnauthorized(err)) {
        clearToken();
        router.replace('/login');
      }
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!input.trim()) return;
    void sendMessage({ text: input });
    setInput('');
  }

  function handleLogout() {
    clearToken();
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
            className="text-xs uppercase tracking-wide text-ink/50 hover:text-ink"
          >
            Sair
          </button>
        </div>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-6 py-6">
        {messages.length === 0 && (
          <p className="text-sm text-ink/50">
            Pergunte sobre suas vendas ou registre uma venda, despesa ou receita — eu cuido do
            resto.
          </p>
        )}
        {messages.map((message) => (
          <div
            key={message.id}
            className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
          >
            <div
              className={
                message.role === 'user'
                  ? 'max-w-[75%] bg-ink px-4 py-2 text-paper'
                  : 'max-w-[75%] space-y-2'
              }
            >
              {message.parts.map((part, index) => {
                if (part.type === 'text') {
                  return (
                    <div
                      key={index}
                      className="space-y-2 text-sm leading-relaxed [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                    >
                      <ReactMarkdown>{part.text}</ReactMarkdown>
                    </div>
                  );
                }
                if (isDynamicToolUIPart(part)) {
                  return <StampBadge key={index} part={part} />;
                }
                return null;
              })}
            </div>
          </div>
        ))}
        {isBusy && <p className="text-xs text-ink/40">respondendo…</p>}
        {error && <p className="text-sm text-debito">Não foi possível processar sua mensagem.</p>}
        <div ref={bottomRef} />
      </div>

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
          className="border-2 border-ink px-4 py-2 font-display text-sm font-bold uppercase tracking-wide disabled:opacity-40"
        >
          Enviar
        </button>
      </form>
    </main>
  );
}
