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
