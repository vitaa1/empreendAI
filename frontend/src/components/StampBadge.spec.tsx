import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DynamicToolUIPart } from 'ai';
import { StampBadge } from './StampBadge';

function toolPart(overrides: Partial<DynamicToolUIPart>): DynamicToolUIPart {
  return {
    type: 'dynamic-tool',
    toolName: 'consultarVendas',
    toolCallId: 'call-1',
    state: 'output-available',
    input: {},
    output: {},
    ...overrides,
  } as DynamicToolUIPart;
}

describe('StampBadge', () => {
  it('mostra o rótulo em português da tool conhecida', () => {
    render(<StampBadge part={toolPart({ toolName: 'registrarVenda' })} />);

    expect(screen.getByText('VENDA REGISTRADA')).toBeInTheDocument();
  });

  it('rotula as tools MCP de consulta externa', () => {
    render(<StampBadge part={toolPart({ toolName: 'consulta_cep' })} />);

    expect(screen.getByText('CEP CONSULTADO')).toBeInTheDocument();
  });

  it('usa rótulo genérico para tool desconhecida, sem expor o nome técnico', () => {
    render(<StampBadge part={toolPart({ toolName: 'ferramenta_secreta' })} />);

    expect(screen.getByText('AÇÃO EXECUTADA')).toBeInTheDocument();
    expect(screen.queryByText(/ferramenta_secreta/)).not.toBeInTheDocument();
  });

  it('mostra o valor monetário das tools de escrita', () => {
    render(<StampBadge part={toolPart({ toolName: 'registrarVenda', output: { total: 42.5 } })} />);

    expect(screen.getByText('R$ 42,50')).toBeInTheDocument();
  });

  it('não trata "total" de tool de consulta como dinheiro', () => {
    // consultarVendas devolve "total" como contagem de itens paginados —
    // exibir isso como R$ seria um erro de leitura do usuário.
    render(<StampBadge part={toolPart({ toolName: 'consultarVendas', output: { total: 7 } })} />);

    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
  });

  // Sem isto, o Analista comparando três meses empilha três carimbos
  // idênticos e o usuário não tem como saber o que cada um consultou.
  it('mostra o mês consultado nas tools de indicadores', () => {
    render(
      <StampBadge
        part={toolPart({
          toolName: 'consultarIndicadores',
          output: { month: '2026-07', grossRevenue: 259 },
        })}
      />,
    );

    expect(screen.getByText('julho/2026')).toBeInTheDocument();
  });

  it('mostra o mês também no cálculo de meta', () => {
    render(
      <StampBadge
        part={toolPart({
          toolName: 'calcularMeta',
          output: { month: '2026-12', targetRevenue: 5000 },
        })}
      />,
    );

    expect(screen.getByText('dezembro/2026')).toBeInTheDocument();
  });

  // Sem o mês, duas simulações seguidas empilhariam dois carimbos idênticos
  // — o mesmo problema achado na validação manual com consultarIndicadores.
  it('mostra o mês simulado no carimbo de cenário', () => {
    render(
      <StampBadge
        part={toolPart({
          toolName: 'simularCenario',
          output: { month: '2026-07', baseline: {}, projected: {} },
        })}
      />,
    );

    expect(screen.getByText('CENÁRIO SIMULADO')).toBeInTheDocument();
    expect(screen.getByText('julho/2026')).toBeInTheDocument();
  });

  // Reforço visual, não só textual: a premissa de "isto é projeção, não
  // fato" não pode depender só do LLM lembrar de dizer isso na resposta.
  // Sem uma borda distinta, o carimbo de simulação fica indistinguível de
  // um carimbo de consulta real (mesma variante neutra).
  it('usa borda tracejada no carimbo de simulação, distinta de um carimbo de fato consultado', () => {
    const { container: simulado } = render(
      <StampBadge part={toolPart({ toolName: 'simularCenario', output: { month: '2026-07' } })} />,
    );
    const { container: consultado } = render(
      <StampBadge
        part={toolPart({ toolName: 'consultarIndicadores', output: { month: '2026-07' } })}
      />,
    );

    expect(simulado.firstElementChild?.className).toContain('border-dashed');
    expect(consultado.firstElementChild?.className).not.toContain('border-dashed');
  });

  it('omite o detalhe quando o mês vem em formato inesperado', () => {
    render(
      <StampBadge
        part={toolPart({
          toolName: 'consultarIndicadores',
          output: { month: 'julho' },
        })}
      />,
    );

    expect(screen.getByText('INDICADORES CONSULTADOS')).toBeInTheDocument();
    expect(screen.queryByText(/julho\//)).not.toBeInTheDocument();
  });

  it('não mostra detalhe enquanto a tool ainda está executando', () => {
    render(
      <StampBadge
        part={toolPart({
          toolName: 'consultarIndicadores',
          state: 'input-available',
          output: undefined,
        })}
      />,
    );

    expect(screen.queryByText(/\/2026/)).not.toBeInTheDocument();
  });

  it('mostra estado de erro com a mensagem, sem o rótulo da tool', () => {
    render(
      <StampBadge
        part={toolPart({
          toolName: 'registrarVenda',
          state: 'output-error',
          errorText: 'Estoque insuficiente',
        })}
      />,
    );

    expect(screen.getByText('ERRO NA AÇÃO')).toBeInTheDocument();
    expect(screen.getByText('Estoque insuficiente')).toBeInTheDocument();
    expect(screen.queryByText('VENDA REGISTRADA')).not.toBeInTheDocument();
  });
});
