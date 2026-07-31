import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HomePage from './page';

describe('HomePage', () => {
  it('apresenta o nome do produto', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { name: /empreendAI/i })).toBeInTheDocument();
  });

  // A raiz era a página "em construção" da Fase 0: quem abria localhost:3000
  // concluía que o projeto estava quebrado e não tinha como chegar ao login
  // sem digitar /login na barra de endereço.
  it('leva ao login por um link visível, sem exigir que a URL seja digitada', () => {
    render(<HomePage />);

    const entrar = screen.getByRole('link', { name: /entrar/i });
    expect(entrar).toHaveAttribute('href', '/login');
  });

  it('explica o que o agente faz antes de pedir credenciais', () => {
    render(<HomePage />);

    expect(screen.getByText(/microempreendedores/i)).toBeInTheDocument();
  });

  // As credenciais existem para serem digitadas: precisam vir rotuladas, não
  // diluídas numa frase — quem chega não deve ter que descobrir qual valor é
  // o e-mail e qual é a senha.
  it('mostra as credenciais do seed rotuladas', () => {
    render(<HomePage />);

    expect(screen.getByText(/^e-mail$/i)).toBeInTheDocument();
    expect(screen.getByText(/^senha$/i)).toBeInTheDocument();
    expect(screen.getByText('demo@empreendai.com')).toBeInTheDocument();
    expect(screen.getByText('demo123456')).toBeInTheDocument();
  });
});
