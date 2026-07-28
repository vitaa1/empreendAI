import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RouteBadge } from './RouteBadge';

describe('RouteBadge', () => {
  it.each([
    ['FINANCE', 'Financeiro'],
    ['SALES', 'Comercial'],
    ['ANALYST', 'Analista'],
    ['GENERAL', 'Geral'],
  ])('mostra o rótulo em português da rota %s', (route, label) => {
    render(<RouteBadge route={route as never} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  // O nome técnico da rota é detalhe interno; se o backend passar a emitir
  // uma rota nova, é melhor não mostrar nada do que vazar "JURIDICO" cru na
  // tela do empreendedor.
  it('não renderiza nada para rota desconhecida', () => {
    const { container } = render(<RouteBadge route={'JURIDICO' as never} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('não expõe o valor técnico da rota', () => {
    render(<RouteBadge route="FINANCE" />);

    expect(screen.queryByText(/FINANCE/)).not.toBeInTheDocument();
  });
});
