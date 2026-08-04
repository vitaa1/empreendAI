import { Test } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CustomersService } from './customers.service';
import { PrismaService } from '../prisma/prisma.service';

const BUSINESS_ID = 'biz-1';

describe('CustomersService', () => {
  let service: CustomersService;
  let prisma: {
    customer: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      customer: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(CustomersService);
  });

  describe('create', () => {
    it('cria um cliente associado ao business informado', async () => {
      prisma.customer.create.mockResolvedValue({
        id: 'cust-1',
        businessId: BUSINESS_ID,
        name: 'Maria',
        contact: '11999999999',
        notes: null,
      });

      const result = await service.create(BUSINESS_ID, {
        name: 'Maria',
        contact: '11999999999',
      });

      expect(result).toEqual({
        id: 'cust-1',
        name: 'Maria',
        contact: '11999999999',
        notes: null,
      });
      const createArgs = prisma.customer.create.mock.calls[0][0] as {
        data: { businessId: string };
      };
      expect(createArgs.data.businessId).toBe(BUSINESS_ID);
    });
  });

  describe('findAll', () => {
    it('pagina e filtra por busca de nome', async () => {
      prisma.customer.findMany.mockResolvedValue([
        { id: 'cust-1', name: 'Maria', contact: null, notes: null },
      ]);
      prisma.customer.count.mockResolvedValue(1);

      const result = await service.findAll(BUSINESS_ID, {
        page: 2,
        limit: 10,
        search: 'maria',
      });

      expect(result).toEqual({
        items: [{ id: 'cust-1', name: 'Maria', contact: null, notes: null }],
        total: 1,
        page: 2,
        limit: 10,
      });

      const findManyArgs = prisma.customer.findMany.mock.calls[0][0] as {
        where: { businessId: string };
        skip: number;
        take: number;
      };
      expect(findManyArgs.where.businessId).toBe(BUSINESS_ID);
      expect(findManyArgs.skip).toBe(10);
      expect(findManyArgs.take).toBe(10);
    });

    it('lista sem aplicar filtro de busca quando nenhum é informado', async () => {
      prisma.customer.findMany.mockResolvedValue([]);
      prisma.customer.count.mockResolvedValue(0);

      await service.findAll(BUSINESS_ID, { page: 1, limit: 20 });

      const findManyArgs = prisma.customer.findMany.mock.calls[0][0] as {
        where: { businessId: string; name?: unknown };
      };
      expect(findManyArgs.where).toEqual({ businessId: BUSINESS_ID });
    });
  });

  describe('findOne', () => {
    it('lança NotFoundException quando o cliente não existe ou não é do tenant', async () => {
      prisma.customer.findFirst.mockResolvedValue(null);

      await expect(service.findOne(BUSINESS_ID, 'cust-x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retorna o cliente encontrado', async () => {
      prisma.customer.findFirst.mockResolvedValue({
        id: 'cust-1',
        name: 'Maria',
        contact: null,
        notes: null,
      });

      const result = await service.findOne(BUSINESS_ID, 'cust-1');

      expect(result.name).toBe('Maria');
    });
  });

  describe('update', () => {
    it('lança NotFoundException ao atualizar cliente de outro tenant', async () => {
      prisma.customer.findFirst.mockResolvedValue(null);

      await expect(
        service.update(BUSINESS_ID, 'cust-1', { name: 'Outra' }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.customer.update).not.toHaveBeenCalled();
    });

    it('atualiza os campos informados', async () => {
      prisma.customer.findFirst.mockResolvedValue({
        id: 'cust-1',
        businessId: BUSINESS_ID,
      });
      prisma.customer.update.mockResolvedValue({
        id: 'cust-1',
        name: 'Maria Nova',
        contact: null,
        notes: null,
      });

      const result = await service.update(BUSINESS_ID, 'cust-1', {
        name: 'Maria Nova',
      });

      expect(result.name).toBe('Maria Nova');
    });
  });

  describe('remove', () => {
    it('lança NotFoundException ao remover cliente de outro tenant', async () => {
      prisma.customer.findFirst.mockResolvedValue(null);

      await expect(service.remove(BUSINESS_ID, 'cust-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.customer.delete).not.toHaveBeenCalled();
    });

    it('lança ConflictException quando o cliente possui vendas (FK violation)', async () => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
      prisma.customer.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('violates foreign key', {
          code: 'P2003',
          clientVersion: '6.19.3',
        }),
      );

      await expect(service.remove(BUSINESS_ID, 'cust-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('remove o cliente quando pertence ao tenant', async () => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
      prisma.customer.delete.mockResolvedValue({ id: 'cust-1' });

      await service.remove(BUSINESS_ID, 'cust-1');

      expect(prisma.customer.delete).toHaveBeenCalledWith({
        where: { id: 'cust-1' },
      });
    });
  });
});
