import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AgentRoute,
  Conversation,
  Message,
  MessageRole,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { PersistedToolCall } from './tool-call-collector';

@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureConversation(
    businessId: string,
    conversationId: string,
  ): Promise<Conversation> {
    const existing = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
    });

    if (existing) {
      if (existing.businessId !== businessId) {
        throw new ForbiddenException(
          'Esta conversa não pertence a este negócio',
        );
      }
      return existing;
    }

    return this.prisma.conversation.create({
      data: { id: conversationId, businessId },
    });
  }

  // businessId é redundante com a checagem já feita em ensureConversation,
  // mas exigi-lo aqui também evita que um chamador futuro (ex.: um endpoint
  // de histórico) esqueça de validar a posse da conversa antes de ler/
  // escrever mensagens — defesa em profundidade contra IDOR entre negócios.
  loadHistory(businessId: string, conversationId: string): Promise<Message[]> {
    return this.prisma.message.findMany({
      where: { conversationId, conversation: { businessId } },
      orderBy: { createdAt: 'asc' },
    });
  }

  // Variante do loadHistory para o endpoint REST: enquanto o loadHistory
  // devolve [] silenciosamente (o fluxo de chat já validou a posse antes,
  // no ensureConversation), aqui o cliente precisa distinguir "conversa não
  // existe" de "conversa não é sua" para se recuperar. 403 no caso alheio é
  // a convenção já usada no ensureConversation, e a mitigação registrada é
  // o id ser UUID v4 (não adivinhável — ver ChatRequestDto).
  // Uma consulta só (include em vez de findUnique + findMany); o índice
  // [conversationId, createdAt] já cobre a ordenação.
  async getMessages(
    businessId: string,
    conversationId: string,
  ): Promise<Message[]> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });

    if (!conversation) {
      throw new NotFoundException('Conversa não encontrada');
    }
    if (conversation.businessId !== businessId) {
      throw new ForbiddenException('Esta conversa não pertence a este negócio');
    }

    return conversation.messages;
  }

  // Rastro do turno do assistente. Agrupados num objeto (e não em mais dois
  // parâmetros posicionais) porque são ambos opcionais e do mesmo tipo de
  // "extra": em posição, trocar um pelo outro na chamada compilaria.
  async appendMessage(
    businessId: string,
    conversationId: string,
    role: MessageRole,
    content: string,
    trace: {
      toolCalls?: PersistedToolCall[] | null;
      route?: AgentRoute | null;
    } = {},
  ): Promise<Message> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, businessId },
    });
    if (!conversation) {
      throw new ForbiddenException('Esta conversa não pertence a este negócio');
    }
    return this.prisma.message.create({
      data: {
        conversationId,
        role,
        content,
        // Omitidos (não null explícito) quando não há o que gravar: mantém a
        // coluna no default e evita gravar "[]" à toa. Mensagem do usuário
        // nunca tem rota — quem é roteado é a resposta.
        ...(trace.toolCalls?.length
          ? { toolCalls: trace.toolCalls as unknown as Prisma.InputJsonValue }
          : {}),
        ...(trace.route ? { route: trace.route } : {}),
      },
    });
  }
}
