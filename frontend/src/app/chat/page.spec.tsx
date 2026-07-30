import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChatPage from './page';

const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn() }),
}));

// Stub do chat: expõe o id que recebeu e um gatilho para os callbacks, para
// o teste exercitar o gate (quem decide trocar de conversa) sem envolver o
// useChat nem streaming.
vi.mock('@/components/ChatConversation', () => ({
  ChatConversation: ({
    conversationId,
    onConversationReset,
    onSessionExpired,
  }: {
    conversationId: string;
    onConversationReset: () => void;
    onSessionExpired: () => void;
  }) => (
    <div>
      <span data-testid="conversation-id">{conversationId}</span>
      <button type="button" onClick={onConversationReset}>
        forçar reset
      </button>
      <button type="button" onClick={onSessionExpired}>
        forçar expiração
      </button>
    </div>
  ),
}));

const TOKEN_KEY = 'empreendai:accessToken';
const USER_ID_KEY = 'empreendai:userId';
const USER_ID = 'user-1';
const CONVERSATION_KEY = `empreendai:conversationId:${USER_ID}`;

function mockHistoryResponse(status: number, body: unknown = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }),
  );
}

describe('ChatPage (portão da conversa)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    localStorage.setItem(TOKEN_KEY, 'token-fake');
    localStorage.setItem(USER_ID_KEY, USER_ID);
  });

  it('manda para o login quando não há sessão', async () => {
    localStorage.clear();
    mockHistoryResponse(200);

    render(<ChatPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
  });

  it('hidrata o chat com o histórico da conversa salva', async () => {
    localStorage.setItem(CONVERSATION_KEY, '33333333-3333-4333-8333-333333333333');
    mockHistoryResponse(200, [
      { id: 'msg-1', role: 'user', parts: [{ type: 'text', text: 'oi' }] },
    ]);

    render(<ChatPage />);

    await waitFor(() =>
      expect(screen.getByTestId('conversation-id')).toHaveTextContent(
        '33333333-3333-4333-8333-333333333333',
      ),
    );
  });

  it('troca por uma conversa nova quando o histórico responde 403', async () => {
    const alheia = '44444444-4444-4444-8444-444444444444';
    localStorage.setItem(CONVERSATION_KEY, alheia);
    mockHistoryResponse(403);

    render(<ChatPage />);

    await waitFor(() => expect(screen.getByTestId('conversation-id')).toBeInTheDocument());
    expect(screen.getByTestId('conversation-id')).not.toHaveTextContent(alheia);
    expect(localStorage.getItem(CONVERSATION_KEY)).not.toBe(alheia);
  });

  it('troca a conversa em exibição quando o chat pede reset (403 no meio da conversa)', async () => {
    const antiga = '55555555-5555-4555-8555-555555555555';
    localStorage.setItem(CONVERSATION_KEY, antiga);
    mockHistoryResponse(200);
    const user = userEvent.setup();

    render(<ChatPage />);
    await waitFor(() => expect(screen.getByTestId('conversation-id')).toHaveTextContent(antiga));

    await user.click(screen.getByRole('button', { name: /forçar reset/i }));

    // O id em exibição precisa mudar de verdade: só escrever no localStorage
    // deixaria a tela presa na conversa velha, e toda mensagem seguinte
    // continuaria falhando com 403.
    await waitFor(() =>
      expect(screen.getByTestId('conversation-id')).not.toHaveTextContent(antiga),
    );
    expect(localStorage.getItem(CONVERSATION_KEY)).not.toBe(antiga);
  });

  it('limpa a sessão (mas não a conversa) e volta ao login quando o chat sinaliza expiração', async () => {
    const conversaAtual = '66666666-6666-4666-8666-666666666666';
    localStorage.setItem(CONVERSATION_KEY, conversaAtual);
    mockHistoryResponse(200);
    const user = userEvent.setup();

    render(<ChatPage />);
    await waitFor(() => expect(screen.getByTestId('conversation-id')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /forçar expiração/i }));

    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    // conversationId é escopado por usuário: relogar o mesmo usuário deve
    // retomar esta conversa, não perder o lugar por causa da sessão ter
    // expirado.
    expect(localStorage.getItem(CONVERSATION_KEY)).toBe(conversaAtual);
    expect(replace).toHaveBeenCalledWith('/login');
  });
});
