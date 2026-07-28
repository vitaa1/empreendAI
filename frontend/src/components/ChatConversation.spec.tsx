import { render, screen } from '@testing-library/react';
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

function uiMessage(id: string, role: 'user' | 'assistant', text: string): ChatUIMessage {
  return { id, role, parts: [{ type: 'text', text }] } as ChatUIMessage;
}

describe('ChatConversation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('empreendai:accessToken', 'token-fake');
    localStorage.setItem('empreendai:conversationId', CONVERSATION_ID);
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

  it('logout limpa token e conversa antes de voltar ao login', async () => {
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

    // Se o id da conversa sobrevivesse ao logout, o próximo usuário a logar
    // neste navegador herdaria a conversa e receberia 403 em toda mensagem.
    expect(localStorage.getItem('empreendai:accessToken')).toBeNull();
    expect(localStorage.getItem('empreendai:conversationId')).toBeNull();
    expect(push).toHaveBeenCalledWith('/login');
  });
});
