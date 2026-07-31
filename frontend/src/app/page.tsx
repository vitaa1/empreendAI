import Link from 'next/link';

// Server Component: a raiz é conteúdo estático, sem estado nem interação — não
// precisa de 'use client'. Para onde ir depois de entrar continua sendo decisão
// do /login, que já redireciona para /chat quando há token.
//
// O visual não é novo: reusa o sistema de globals.css (papel, tinta, pauta,
// carimbo) e o mesmo par IBM Plex Mono/Sans do resto do app. A página é uma
// página de caderneta — por isso os itens são linhas pautadas, não cartões:
// numa caderneta, lançamento é linha.

// Demonstra a tese do produto com um caso real do domínio (o mesmo "vendi
// coxinhas" que aparece nos testes do router): a frase solta vira lançamento.
const EXEMPLO = {
  fala: 'vendi 5 coxinhas a 6 reais',
  data: '31/07',
  historico: 'Venda · Coxinha ×5',
  valor: '+R$ 30,00',
};

const ESPECIALISTAS = [
  { nome: 'Financeiro', atende: 'despesas, receitas, lucro, margem e metas' },
  { nome: 'Comercial', atende: 'vendas com baixa de estoque, produtos e clientes' },
  { nome: 'Analista', atende: 'comparação entre meses e simulação de preço' },
  { nome: 'Conhecimento', atende: 'dúvidas de MEI e DAS, com a fonte citada' },
];

export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-2xl rounded-2xl border-2 border-ink bg-paper shadow-[0_16px_40px_-16px_rgba(30,43,36,0.35)]">
        <header className="flex flex-col gap-5 px-7 pb-7 pt-8 sm:px-10">
          <h1 className="font-display text-xs font-bold uppercase tracking-[0.28em] text-ink/50">
            empreendAI
          </h1>

          <p className="font-display text-3xl font-medium leading-[1.15] tracking-tight sm:text-4xl">
            Você escreve.
            <br />
            Ele lança.
          </p>

          <p className="max-w-prose text-sm leading-relaxed text-ink/75">
            Um agente de IA para microempreendedores: conte o que aconteceu no negócio, em
            português, e ele registra, calcula e explica. Sempre a partir do dado real do seu caixa
            — nunca de achismo.
          </p>
        </header>

        {/* Assinatura da página: a transformação que o produto faz, numa pauta. */}
        <section
          aria-label="Exemplo de lançamento"
          className="border-y border-dashed border-rule bg-white/40 px-7 py-6 sm:px-10"
        >
          <p className="font-display text-sm text-ink/60">
            <span className="text-ink/40">você&nbsp;·&nbsp;</span>
            <span className="italic">“{EXEMPLO.fala}”</span>
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-rule pt-4">
            <p className="font-display text-sm">
              <span className="text-ink/50">{EXEMPLO.data}</span>
              <span className="mx-2 text-rule">|</span>
              <span className="text-ink/80">{EXEMPLO.historico}</span>
            </p>
            <div className="flex items-center gap-4">
              <span className="font-display text-sm font-bold text-credito">{EXEMPLO.valor}</span>
              <span className="inline-flex rotate-[-1.5deg] border-2 border-credito px-2.5 py-1 font-display text-[0.65rem] font-bold uppercase tracking-wide text-credito">
                Registrado
              </span>
            </div>
          </div>
        </section>

        <section className="px-7 py-6 sm:px-10" aria-labelledby="quem-atende">
          <h2
            id="quem-atende"
            className="font-display text-[0.65rem] font-bold uppercase tracking-[0.22em] text-ink/45"
          >
            Quem atende
          </h2>

          <ul className="mt-3">
            {ESPECIALISTAS.map((especialista) => (
              <li
                key={especialista.nome}
                className="flex flex-wrap items-baseline gap-x-3 border-b border-dashed border-rule py-2.5 last:border-b-0"
              >
                <span className="font-display text-xs font-bold uppercase tracking-wide text-ink">
                  {especialista.nome}
                </span>
                <span className="text-sm text-ink/65">{especialista.atende}</span>
              </li>
            ))}
          </ul>

          <p className="mt-4 text-xs leading-relaxed text-ink/55">
            A resposta mostra qual especialista atendeu e qual ferramenta foi usada — é possível
            conferir de onde veio cada número.
          </p>
        </section>

        <div className="flex flex-col items-center gap-4 border-t border-dashed border-rule px-7 pb-8 pt-6 sm:px-10">
          <Link
            href="/login"
            className="rotate-[-2deg] border-2 border-ink px-7 py-2 font-display text-sm font-bold uppercase tracking-widest text-ink transition-transform duration-150 hover:rotate-0 focus-visible:rotate-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-credito motion-reduce:transition-none"
          >
            Entrar
          </Link>
          {/* As credenciais existem para serem digitadas: valor em contraste
              total e rótulos no mesmo estilo dos campos do /login, para quem
              chega reconhecer o que preencher na tela seguinte. */}
          <div className="w-full max-w-xs rounded-lg border border-dashed border-rule bg-white/40 px-4 py-3">
            <p className="font-display text-[0.6rem] font-bold uppercase tracking-[0.18em] text-ink/45">
              Usuário de demonstração
            </p>
            <dl className="mt-2 space-y-1">
              <div className="flex items-baseline gap-3">
                <dt className="w-12 shrink-0 text-[0.7rem] font-medium uppercase tracking-wide text-ink/60">
                  e-mail
                </dt>
                <dd className="font-display text-sm font-bold text-ink">demo@empreendai.com</dd>
              </div>
              <div className="flex items-baseline gap-3">
                <dt className="w-12 shrink-0 text-[0.7rem] font-medium uppercase tracking-wide text-ink/60">
                  senha
                </dt>
                <dd className="font-display text-sm font-bold text-ink">demo123456</dd>
              </div>
            </dl>
            <p className="mt-2.5 text-[0.7rem] leading-snug text-ink/50">
              Criado pelo seed do banco ao subir o ambiente de desenvolvimento.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
