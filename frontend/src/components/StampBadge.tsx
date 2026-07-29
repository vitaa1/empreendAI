import type { DynamicToolUIPart } from 'ai';

type Variant = 'credito' | 'debito' | 'neutro' | 'projecao';

const TOOL_LABELS: Record<string, { label: string; variant: Variant }> = {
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
  simularCenario: { label: 'CENÁRIO SIMULADO', variant: 'projecao' },
};

// "projecao" usa borda tracejada: reforço visual de que o resultado é uma
// projeção hipotética, não um fato consultado do banco — a premissa de
// volume constante não pode depender só do LLM lembrar de dizer isso.
const VARIANT_CLASSES: Record<Variant, string> = {
  credito: 'border-credito text-credito',
  debito: 'border-debito text-debito',
  neutro: 'border-carimbo text-carimbo',
  projecao: 'border-carimbo text-carimbo border-dashed',
};

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function money(value: unknown): string | null {
  if (typeof value !== 'number') return null;
  return `R$ ${value.toFixed(2).replace('.', ',')}`;
}

// Tabela própria em vez de Intl sobre um Date: montar Date a partir de
// "YYYY-MM" reintroduz fuso horário num dado que não tem hora nenhuma, e
// "2026-07" viraria junho em qualquer fuso a oeste de Greenwich.
function month(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return null;
  const name = MONTH_NAMES[Number(match[2]) - 1];
  return name ? `${name}/${match[1]}` : null;
}

// O detalhe do carimbo é por tool, não por nome de campo: tools de consulta
// também têm um campo "total" (contagem de itens paginados) que não é
// dinheiro, e mostrá-lo como R$ seria um erro de leitura para o usuário.
//
// As de consulta mostram o mês porque, sem isso, o Analista comparando três
// meses empilha três carimbos idênticos — foi o que apareceu na validação
// manual da Fase 4 e não dava para saber o que cada um tinha consultado.
//
// O backend (agent.service.ts) já desembrulha o output bruto do LangChain
// antes de chegar aqui — este componente só lê o objeto de negócio real.
const DETAIL_BY_TOOL: Record<string, (output: Record<string, unknown>) => string | null> = {
  registrarVenda: (output) => money(output.total),
  registrarReceita: (output) => money(output.amount),
  registrarDespesa: (output) => money(output.amount),
  consultarIndicadores: (output) => month(output.month),
  calcularMeta: (output) => month(output.month),
  simularCenario: (output) => month(output.month),
};

function extractDetail(toolName: string, output: unknown): string | null {
  const extract = DETAIL_BY_TOOL[toolName];
  if (!extract || typeof output !== 'object' || output === null) return null;
  return extract(output as Record<string, unknown>);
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
