import type { AgentRoute } from '@/lib/chat-message';

const ROUTE_LABELS: Record<AgentRoute, string> = {
  FINANCE: 'Financeiro',
  SALES: 'Comercial',
  ANALYST: 'Analista',
  GENERAL: 'Geral',
};

// Deliberadamente discreto, ao contrário do StampBadge: o carimbo de tool
// marca uma ação executada no negócio, esta etiqueta só diz quem atendeu.
// Se as duas competissem visualmente, a informação que importa (o que foi
// feito com o dinheiro do usuário) perderia destaque.
export function RouteBadge({ route }: { route: AgentRoute }) {
  const label = ROUTE_LABELS[route];
  // Rota desconhecida (backend à frente do frontend) não vira etiqueta:
  // melhor não mostrar nada do que expor o valor técnico do enum.
  if (!label) return null;

  return (
    <p className="flex items-center gap-2 font-display text-[0.65rem] uppercase tracking-widest text-ink/45">
      <span aria-hidden className="h-px w-4 bg-rule" />
      {label}
    </p>
  );
}
