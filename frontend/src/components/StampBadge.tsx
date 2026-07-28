import type { DynamicToolUIPart } from 'ai';

const TOOL_LABELS: Record<string, { label: string; variant: 'credito' | 'debito' | 'neutro' }> = {
  registrarVenda: { label: 'VENDA REGISTRADA', variant: 'credito' },
  registrarReceita: { label: 'RECEITA REGISTRADA', variant: 'credito' },
  registrarDespesa: { label: 'DESPESA REGISTRADA', variant: 'debito' },
  consultarIndicadores: { label: 'INDICADORES CONSULTADOS', variant: 'neutro' },
  consultarVendas: { label: 'VENDAS CONSULTADAS', variant: 'neutro' },
  consultarProdutos: { label: 'PRODUTOS CONSULTADOS', variant: 'neutro' },
  consultarClientes: { label: 'CLIENTES CONSULTADOS', variant: 'neutro' },
  calcularMeta: { label: 'META CALCULADA', variant: 'neutro' },
  buscarConhecimento: { label: 'CONHECIMENTO CONSULTADO', variant: 'neutro' },
  consulta_cep: { label: 'CEP CONSULTADO', variant: 'neutro' },
  consulta_cnpj: { label: 'CNPJ CONSULTADO', variant: 'neutro' },
};

const VARIANT_CLASSES = {
  credito: 'border-credito text-credito',
  debito: 'border-debito text-debito',
  neutro: 'border-carimbo text-carimbo',
} as const;

// Só as tools de escrita têm um valor monetário único que faça sentido
// mostrar no carimbo — cada uma delas devolve o valor num campo diferente
// (registrarVenda soma os itens em "total"; despesa/receita são um único
// lançamento em "amount"). Tools de consulta também têm campos chamados
// "total" (ex.: contagem de itens paginados), que não são dinheiro — por
// isso a extração é restrita por nome de tool, não por nome de campo.
// O backend (agent.service.ts) já desembrulha o output bruto do LangChain
// antes de chegar aqui — este componente só lê o objeto de negócio real.
const MONETARY_FIELD_BY_TOOL: Record<string, 'total' | 'amount'> = {
  registrarVenda: 'total',
  registrarReceita: 'amount',
  registrarDespesa: 'amount',
};

function extractDetail(toolName: string, output: unknown): string | null {
  const field = MONETARY_FIELD_BY_TOOL[toolName];
  if (!field || typeof output !== 'object' || output === null) return null;
  const value = (output as Record<string, unknown>)[field];
  if (typeof value !== 'number') return null;
  return `R$ ${value.toFixed(2).replace('.', ',')}`;
}

export function StampBadge({ part }: { part: DynamicToolUIPart }) {
  const isError = part.state === 'output-error';
  const isPending = part.state !== 'output-available' && part.state !== 'output-error';
  const known = TOOL_LABELS[part.toolName];
  const variant = isError ? 'debito' : (known?.variant ?? 'neutro');
  // Fallback genérico, nunca part.toolName: nome técnico de tool (local ou
  // vinda do catálogo MCP) não deve vazar cru na UI.
  const label = isError ? 'ERRO NA AÇÃO' : (known?.label ?? 'AÇÃO EXECUTADA');
  const detail = !isError && !isPending ? extractDetail(part.toolName, part.output) : null;

  return (
    <div
      className={`inline-flex rotate-[-1.5deg] flex-col items-start gap-0.5 border-2 px-3 py-1.5 font-display text-xs uppercase tracking-wide ${VARIANT_CLASSES[variant]} ${isPending ? 'opacity-50' : ''}`}
    >
      <span className="font-bold">{label}</span>
      {detail && <span className="normal-case tracking-normal">{detail}</span>}
      {isError && part.errorText && (
        <span className="max-w-xs normal-case tracking-normal">{part.errorText}</span>
      )}
    </div>
  );
}
