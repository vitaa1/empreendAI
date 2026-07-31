import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './page';

const replace = vi.fn();
const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace, refresh: vi.fn() }),
}));

const TOKEN_KEY = 'empreendai:accessToken';

function mockLoginResponse(response: Partial<Response> & { json?: () => unknown }) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function fillAndSubmit(email = 'dono@negocio.com', senha = 'senha-correta') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('E-mail'), email);
  await user.type(screen.getByLabelText('Senha'), senha);
  await user.click(screen.getByRole('button', { name: /entrar/i }));
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('manda direto para o chat quando já existe uma sessão', () => {
    localStorage.setItem(TOKEN_KEY, 'token-fake');

    render(<LoginPage />);

    expect(replace).toHaveBeenCalledWith('/chat');
  });

  it('não redireciona quando não há sessão salva', () => {
    render(<LoginPage />);

    expect(replace).not.toHaveBeenCalled();
  });

  it('login bem-sucedido salva o token e navega para o chat', async () => {
    mockLoginResponse({
      ok: true,
      status: 200,
      json: async () => ({
        accessToken: 'token-novo',
        user: {
          id: 'user-1',
          email: 'dono@negocio.com',
          name: 'Dono',
          business: { id: 'biz-1', name: 'Loja' },
        },
      }),
    });
    render(<LoginPage />);

    await fillAndSubmit();

    await waitFor(() => expect(push).toHaveBeenCalledWith('/chat'));
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-novo');
  });

  it('credenciais inválidas (401) mostram mensagem específica', async () => {
    mockLoginResponse({ ok: false, status: 401 });
    render(<LoginPage />);

    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it('erro inesperado do servidor mostra mensagem genérica', async () => {
    mockLoginResponse({ ok: false, status: 500 });
    render(<LoginPage />);

    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível entrar. Tente novamente.',
    );
  });

  it('falha de rede mostra mensagem de conexão', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    render(<LoginPage />);

    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível conectar ao servidor.',
    );
  });
});
