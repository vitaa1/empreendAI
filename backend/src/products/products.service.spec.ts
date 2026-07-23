import { Test } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProductsService } from './products.service';
import { PrismaService } from '../prisma/prisma.service';

const BUSINESS_ID = 'biz-1';

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    product: {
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
      product: {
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
        ProductsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(ProductsService);
  });

  describe('create', () => {
    it('cria um produto associado ao business informado', async () => {
      prisma.product.create.mockResolvedValue({
        id: 'prod-1',
        businessId: BUSINESS_ID,
        name: 'Bolo de cenoura',
        category: 'Doces',
        price: new Prisma.Decimal('15.5'),
        stock: 10,
        supplier: null,
        code: null,
      });

      const result = await service.create(BUSINESS_ID, {
        name: 'Bolo de cenoura',
        category: 'Doces',
        price: 15.5,
        stock: 10,
      });

      expect(result).toEqual({
        id: 'prod-1',
        name: 'Bolo de cenoura',
        category: 'Doces',
        price: 15.5,
        stock: 10,
        supplier: null,
        code: null,
      });
      const createArgs = prisma.product.create.mock.calls[0][0] as {
        data: { businessId: string };
      };
      expect(createArgs.data.businessId).toBe(BUSINESS_ID);
    });
  });

  describe('findAll', () => {
    it('pagina e filtra por busca de nome e categoria', async () => {
      prisma.product.findMany.mockResolvedValue([
        {
          id: 'prod-1',
          name: 'Bolo',
          category: 'Doces',
          price: new Prisma.Decimal('10'),
          stock: 5,
          supplier: null,
          code: null,
        },
      ]);
      prisma.product.count.mockResolvedValue(1);

      const result = await service.findAll(BUSINESS_ID, {
        page: 2,
        limit: 10,
        search: 'bolo',
        category: 'Doces',
      });

      expect(result).toEqual({
        items: [
          {
            id: 'prod-1',
            name: 'Bolo',
            category: 'Doces',
            price: 10,
            stock: 5,
            supplier: null,
            code: null,
          },
        ],
        total: 1,
        page: 2,
        limit: 10,
      });

      const findManyArgs = prisma.product.findMany.mock.calls[0][0] as {
        where: { businessId: string; category?: string };
        skip: number;
        take: number;
      };
      expect(findManyArgs.where.businessId).toBe(BUSINESS_ID);
      expect(findManyArgs.where.category).toBe('Doces');
      expect(findManyArgs.skip).toBe(10);
      expect(findManyArgs.take).toBe(10);
    });

    it('lista sem aplicar filtro de busca ou categoria quando nenhum é informado', async () => {
      prisma.product.findMany.mockResolvedValue([]);
      prisma.product.count.mockResolvedValue(0);

      await service.findAll(BUSINESS_ID, { page: 1, limit: 20 });

      const findManyArgs = prisma.product.findMany.mock.calls[0][0] as {
        where: { businessId: string; category?: string };
      };
      expect(findManyArgs.where).toEqual({ businessId: BUSINESS_ID });
    });

    it('filtra produtos com estoque abaixo do valor informado (stockBelow)', async () => {
      prisma.product.findMany.mockResolvedValue([]);
      prisma.product.count.mockResolvedValue(0);

      await service.findAll(BUSINESS_ID, { page: 1, limit: 20, stockBelow: 5 });

      const findManyArgs = prisma.product.findMany.mock.calls[0][0] as {
        where: { businessId: string; stock?: { lt: number } };
      };
      expect(findManyArgs.where).toEqual({
        businessId: BUSINESS_ID,
        stock: { lt: 5 },
      });
    });
  });

  describe('findOne', () => {
    it('lança NotFoundException quando o produto não existe ou não é do tenant', async () => {
      prisma.product.findFirst.mockResolvedValue(null);

      await expect(service.findOne(BUSINESS_ID, 'prod-x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retorna o produto convertendo Decimal para number', async () => {
      prisma.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Bolo',
        category: null,
        price: new Prisma.Decimal('10'),
        stock: 5,
        supplier: null,
        code: null,
      });

      const result = await service.findOne(BUSINESS_ID, 'prod-1');

      expect(result.price).toBe(10);
    });
  });

  describe('update', () => {
    it('lança NotFoundException ao atualizar produto de outro tenant', async () => {
      prisma.product.findFirst.mockResolvedValue(null);

      await expect(
        service.update(BUSINESS_ID, 'prod-1', { stock: 5 }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    it('atualiza os campos informados', async () => {
      prisma.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        businessId: BUSINESS_ID,
      });
      prisma.product.update.mockResolvedValue({
        id: 'prod-1',
        name: 'Bolo novo',
        category: null,
        price: new Prisma.Decimal('12'),
        stock: 3,
        supplier: null,
        code: null,
      });

      const result = await service.update(BUSINESS_ID, 'prod-1', {
        name: 'Bolo novo',
        stock: 3,
      });

      expect(result.name).toBe('Bolo novo');
      expect(result.stock).toBe(3);
    });
  });

  describe('remove', () => {
    it('lança NotFoundException ao remover produto de outro tenant', async () => {
      prisma.product.findFirst.mockResolvedValue(null);

      await expect(service.remove(BUSINESS_ID, 'prod-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.product.delete).not.toHaveBeenCalled();
    });

    it('lança ConflictException quando o produto possui vendas (FK violation)', async () => {
      prisma.product.findFirst.mockResolvedValue({ id: 'prod-1' });
      prisma.product.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('violates foreign key', {
          code: 'P2003',
          clientVersion: '6.19.3',
        }),
      );

      await expect(service.remove(BUSINESS_ID, 'prod-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('remove o produto quando não há vendas associadas', async () => {
      prisma.product.findFirst.mockResolvedValue({ id: 'prod-1' });
      prisma.product.delete.mockResolvedValue({ id: 'prod-1' });

      await service.remove(BUSINESS_ID, 'prod-1');

      expect(prisma.product.delete).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
      });
    });
  });
});
