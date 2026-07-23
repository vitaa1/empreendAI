import { ForbiddenException, Injectable } from '@nestjs/common';
import { Conversation, Message, MessageRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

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

  async appendMessage(
    businessId: string,
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<Message> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, businessId },
    });
    if (!conversation) {
      throw new ForbiddenException('Esta conversa não pertence a este negócio');
    }
    return this.prisma.message.create({
      data: { conversationId, role, content },
    });
  }
}
