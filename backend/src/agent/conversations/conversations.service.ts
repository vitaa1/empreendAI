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

  loadHistory(conversationId: string): Promise<Message[]> {
    return this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
    });
  }

  appendMessage(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<Message> {
    return this.prisma.message.create({
      data: { conversationId, role, content },
    });
  }
}
