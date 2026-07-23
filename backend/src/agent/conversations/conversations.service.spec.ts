import { ForbiddenException } from '@nestjs/common';
import { MessageRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ConversationsService } from './conversations.service';

describe('ConversationsService', () => {
  let service: ConversationsService;
  let prisma: {
    conversation: { findUnique: jest.Mock; create: jest.Mock };
    message: { findMany: jest.Mock; create: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      conversation: { findUnique: jest.fn(), create: jest.fn() },
      message: { findMany: jest.fn(), create: jest.fn() },
    };
    service = new ConversationsService(prisma as unknown as PrismaService);
  });

  describe('ensureConversation', () => {
    it('cria uma conversa nova quando o id ainda não existe', async () => {
      prisma.conversation.findUnique.mockResolvedValue(null);
      prisma.conversation.create.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
      });

      const result = await service.ensureConversation('biz-1', 'conv-1');

      expect(prisma.conversation.create).toHaveBeenCalledWith({
        data: { id: 'conv-1', businessId: 'biz-1' },
      });
      expect(result).toEqual({ id: 'conv-1', businessId: 'biz-1' });
    });

    it('reaproveita a conversa existente quando pertence ao mesmo negócio', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
      });

      const result = await service.ensureConversation('biz-1', 'conv-1');

      expect(prisma.conversation.create).not.toHaveBeenCalled();
      expect(result).toEqual({ id: 'conv-1', businessId: 'biz-1' });
    });

    it('lança ForbiddenException quando a conversa pertence a outro negócio', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 'conv-1',
        businessId: 'outro-negocio',
      });

      await expect(
        service.ensureConversation('biz-1', 'conv-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.conversation.create).not.toHaveBeenCalled();
    });
  });

  describe('loadHistory', () => {
    it('busca as mensagens ordenadas por criação', async () => {
      prisma.message.findMany.mockResolvedValue([]);

      await service.loadHistory('conv-1');

      expect(prisma.message.findMany).toHaveBeenCalledWith({
        where: { conversationId: 'conv-1' },
        orderBy: { createdAt: 'asc' },
      });
    });
  });

  describe('appendMessage', () => {
    it('cria a mensagem com o role e conteúdo informados', async () => {
      prisma.message.create.mockResolvedValue({});

      await service.appendMessage('conv-1', MessageRole.USER, 'oi');

      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          conversationId: 'conv-1',
          role: MessageRole.USER,
          content: 'oi',
        },
      });
    });
  });
});
