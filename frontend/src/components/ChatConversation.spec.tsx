import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatUIMessage } from '@/lib/chat-message';
import { ChatConversation } from './ChatConversation';

const push = vi.fn();
const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace, refresh: vi.fn() }),
}));

const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = 'user-1';
const CONVERSATION_KEY = `empreendai:conversationId:${USER_ID}`;

function uiMessage(id: string, role: 'user' | 'assistant', text: string): ChatUIMessage {
  return { id, role, parts: [{ type: 'text', text }] } as ChatUIMessage;
}

describe('ChatConversation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    localStorage.setItem('empreendai:accessToken', 'token-fake');
    localStorage.setItem('empreendai:userId', USER_ID);
    localStorage.setItem(CONVERSATION_KEY, CONVERSATION_ID);
  });

  it('hidrata a tela com o histórico recebido (a conversa sobrevive ao F5)', () => {
    render(
      <ChatConversation
        conversationId={CONVERSATION_ID}
        onConversationReset={vi.fn()}
        onSessionExpired={vi.fn()}
        initialMessages={[
          uiMessage('msg-1', 'user', 'quanto vendi esse mês?'),
          uiMessage('msg-2', 'assistant', 'Você vendeu R$ 100,00.'),
        ]}
      />,
    );

    expect(screen.getByText('quanto vendi esse mês?')).toBeInTheDocument();
    expect(screen.getByText('Você vendeu R$ 100,00.')).toBeInTheDocument();
  });

  // Critério de aceite da Fase 4 do lado do usuário: o roteamento precisa
  // ser visível, e precisa continuar visível depois de um F5 (é por isso
  // que o teste passa a rota pelo histórico, e não pelo stream ao vivo).
  it('mostra qual especialista atendeu, vindo do histórico', () => {
    render(
      <ChatConversation
        conversationId={CONVERSATION_ID}
        onConversationReset={vi.fn()}
        onSessionExpired={vi.fn()}
        initialMessages={[
          {
            id: 'msg-1',
            role: 'assistant',
            parts: [
              { type: 'data-route', data: { route: 'FINANCE' } },
              { type: 'text', text: 'Você gastou R$ 200,00.' },
            ],
          } as ChatUIMessage,
        ]}
      />,
    );

    expect(screen.getByText('Financeiro')).toBeInTheDocument();
    expect(screen.getByText('Você gastou R$ 200,00.')).toBeInTheDocument();
  });

  it('mostra a mensagem de boas-vindas quando não há histórico', () => {
    render(
      <ChatConversation
        conversationId={CONVERSATION_ID}
        initialMessages={[]}
        onConversationReset={vi.fn()}
        onSessionExpired={vi.fn()}
      />,
    );

    expect(screen.getByText(/Pergunte sobre suas vendas/)).toBeInTheDocument();
  });

  it('logout limpa a sessão (mas não a conversa) antes de voltar ao login', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204 }));
    const user = userEvent.setup();
    render(
      <ChatConversation
        conversationId={CONVERSATION_ID}
        initialMessages={[]}
        onConversationReset={vi.fn()}
        onSessionExpired={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /sair/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
    expect(localStorage.getItem('empreendai:accessToken')).toBeNull();
    // conversationId é escopado por usuário: logout não limpa, pra que
    // relogar o mesmo usuário retome a conversa de onde parou.
    expect(localStorage.getItem(CONVERSATION_KEY)).toBe(CONVERSATION_ID);
  });
});
