import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SuggestionCards } from './SuggestionCards';
import type { Suggestion } from '@/lib/suggestions';

const suggestions: Suggestion[] = [
  {
    type: 'LOW_STOCK',
    title: 'Estoque acabando',
    description: 'Estoque baixo em: Coxinha.',
    prompt: 'Quais produtos estão com estoque baixo?',
  },
  {
    type: 'NEGATIVE_PROFIT',
    title: 'Mês no vermelho',
    description: 'Suas despesas superaram o faturamento em R$ 250,00.',
    prompt: 'Como estão meus indicadores deste mês?',
  },
];

describe('SuggestionCards', () => {
  it('mostra título e descrição de cada sugestão', () => {
    render(<SuggestionCards suggestions={suggestions} onSelect={vi.fn()} />);

    expect(screen.getByText('Estoque acabando')).toBeInTheDocument();
    expect(screen.getByText('Mês no vermelho')).toBeInTheDocument();
    expect(screen.getByText('Estoque baixo em: Coxinha.')).toBeInTheDocument();
  });

  it('envia o prompt vindo do backend ao clicar, sem montar frase no cliente', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<SuggestionCards suggestions={suggestions} onSelect={onSelect} />);

    await user.click(screen.getByRole('button', { name: /estoque acabando/i }));

    expect(onSelect).toHaveBeenCalledWith('Quais produtos estão com estoque baixo?');
  });

  it('não renderiza nada quando não há sugestões', () => {
    const { container } = render(<SuggestionCards suggestions={[]} onSelect={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });
});
