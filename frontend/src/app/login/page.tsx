'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getApiUrl, getToken, saveToken } from '@/lib/auth';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    if (getToken()) {
      router.replace('/chat');
    }
  }, [router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErro(null);
    setCarregando(true);

    try {
      const response = await fetch(`${getApiUrl()}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: senha }),
      });

      if (!response.ok) {
        setErro(
          response.status === 401
            ? 'E-mail ou senha incorretos.'
            : 'Não foi possível entrar. Tente novamente.',
        );
        return;
      }

      const data = (await response.json()) as { accessToken: string };
      saveToken(data.accessToken);
      router.push('/chat');
    } catch {
      setErro('Não foi possível conectar ao servidor.');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm border border-rule bg-paper shadow-[0_12px_32px_-12px_rgba(30,43,36,0.25)]">
        <div className="border-b border-dashed border-rule px-6 pb-4 pt-6 text-center">
          <p className="font-display text-xl font-medium tracking-tight">empreendAI</p>
          <p className="mt-1 text-xs text-ink/60">assistente financeiro do seu negócio</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-6">
          <div className="space-y-1">
            <label
              htmlFor="email"
              className="text-xs font-medium uppercase tracking-wide text-ink/70"
            >
              E-mail
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-rule bg-white/40 px-3 py-2 text-sm outline-none focus:border-ink focus-visible:ring-2 focus-visible:ring-credito"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="senha"
              className="text-xs font-medium uppercase tracking-wide text-ink/70"
            >
              Senha
            </label>
            <input
              id="senha"
              type="password"
              required
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="w-full border border-rule bg-white/40 px-3 py-2 text-sm outline-none focus:border-ink focus-visible:ring-2 focus-visible:ring-credito"
            />
          </div>

          {erro && (
            <p role="alert" className="text-sm text-debito">
              {erro}
            </p>
          )}

          <div className="flex justify-center pt-2">
            <button
              type="submit"
              disabled={carregando}
              className="cursor-pointer rotate-[-2deg] border-2 border-ink px-6 py-2 font-display text-sm font-bold uppercase tracking-widest text-ink transition-transform duration-150 hover:rotate-0 focus-visible:rotate-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-credito disabled:cursor-not-allowed disabled:opacity-50"
            >
              {carregando ? 'Entrando…' : 'Entrar'}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
