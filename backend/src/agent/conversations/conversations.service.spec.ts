import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AgentRoute, MessageRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ConversationsService } from './conversations.service';

describe('ConversationsService', () => {
  let service: ConversationsService;
  let prisma: {
    conversation: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    message: { findMany: jest.Mock; create: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      conversation: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
      },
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
    it('busca as mensagens ordenadas por criação, filtrando pelo negócio dono da conversa', async () => {
      prisma.message.findMany.mockResolvedValue([]);

      await service.loadHistory('biz-1', 'conv-1');

      expect(prisma.message.findMany).toHaveBeenCalledWith({
        where: {
          conversationId: 'conv-1',
          conversation: { businessId: 'biz-1' },
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  });

  describe('getMessages', () => {
    it('devolve as mensagens da conversa em uma única consulta', async () => {
      const messages = [{ id: 'msg-1' }];
      prisma.conversation.findUnique.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
        messages,
      });

      const result = await service.getMessages('biz-1', 'conv-1');

      // Uma ida ao banco só: findUnique com include, não findUnique +
      // findMany.
      expect(prisma.message.findMany).not.toHaveBeenCalled();
      expect(prisma.conversation.findUnique).toHaveBeenCalledWith({
        where: { id: 'conv-1' },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });
      expect(result).toBe(messages);
    });

    it('lança NotFoundException quando a conversa não existe', async () => {
      prisma.conversation.findUnique.mockResolvedValue(null);

      await expect(service.getMessages('biz-1', 'conv-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lança ForbiddenException quando a conversa é de outro negócio', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 'conv-1',
        businessId: 'outro-negocio',
        messages: [],
      });

      await expect(service.getMessages('biz-1', 'conv-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('appendMessage', () => {
    it('cria a mensagem quando a conversa pertence ao negócio informado', async () => {
      prisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
      });
      prisma.message.create.mockResolvedValue({});

      await service.appendMessage('biz-1', 'conv-1', MessageRole.USER, 'oi');

      expect(prisma.conversation.findFirst).toHaveBeenCalledWith({
        where: { id: 'conv-1', businessId: 'biz-1' },
      });
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          conversationId: 'conv-1',
          role: MessageRole.USER,
          content: 'oi',
        },
      });
    });

    it('persiste o rastro das tools quando o turno usou alguma', async () => {
      prisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
      });
      prisma.message.create.mockResolvedValue({});
      const toolCalls = [
        {
          toolCallId: 'call-1',
          toolName: 'consultarIndicadores',
          input: {},
          output: {},
        },
      ];

      await service.appendMessage(
        'biz-1',
        'conv-1',
        MessageRole.ASSISTANT,
        'resposta',
        { toolCalls },
      );

      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          conversationId: 'conv-1',
          role: MessageRole.ASSISTANT,
          content: 'resposta',
          toolCalls,
        },
      });
    });

    it('grava a rota escolhida pelo router junto da resposta', async () => {
      prisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
      });
      prisma.message.create.mockResolvedValue({});

      await service.appendMessage(
        'biz-1',
        'conv-1',
        MessageRole.ASSISTANT,
        'resposta',
        { route: AgentRoute.FINANCE },
      );

      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          conversationId: 'conv-1',
          role: MessageRole.ASSISTANT,
          content: 'resposta',
          route: AgentRoute.FINANCE,
        },
      });
    });

    // Mensagem do usuário nunca tem rota: quem é roteado é a resposta.
    it('não grava rota quando ela não é informada', async () => {
      prisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
      });
      prisma.message.create.mockResolvedValue({});

      await service.appendMessage('biz-1', 'conv-1', MessageRole.USER, 'oi');

      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          conversationId: 'conv-1',
          role: MessageRole.USER,
          content: 'oi',
        },
      });
    });

    it('não grava toolCalls quando o turno não usou tool', async () => {
      prisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        businessId: 'biz-1',
      });
      prisma.message.create.mockResolvedValue({});

      await service.appendMessage(
        'biz-1',
        'conv-1',
        MessageRole.ASSISTANT,
        'resposta',
        { toolCalls: null },
      );

      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          conversationId: 'conv-1',
          role: MessageRole.ASSISTANT,
          content: 'resposta',
        },
      });
    });

    it('lança ForbiddenException quando a conversa não pertence ao negócio informado', async () => {
      prisma.conversation.findFirst.mockResolvedValue(null);

      await expect(
        service.appendMessage('biz-1', 'conv-1', MessageRole.USER, 'oi'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.message.create).not.toHaveBeenCalled();
    });
  });
});
