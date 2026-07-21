import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/pagination.interface';
import { CreateSaleDto } from './dto/create-sale.dto';
import { ListSalesQueryDto } from './dto/list-sales-query.dto';

export interface SaleItemDto {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface SaleDto {
  id: string;
  customerId: string | null;
  total: number;
  paymentType: string;
  createdAt: Date;
  items: SaleItemDto[];
}

type SaleWithItems = Prisma.SaleGetPayload<{
  include: { items: { include: { product: true } } };
}>;

// Só create/findAll/findOne: editar uma venda já registrada exigiria estornar
// e reaplicar a baixa de estoque, uma feature própria fora do escopo desta fase.
@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(businessId: string, dto: CreateSaleDto): Promise<SaleDto> {
    const sale = await this.prisma.$transaction(async (tx) => {
      if (dto.customerId) {
        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, businessId },
        });
        if (!customer) {
          throw new NotFoundException('Cliente não encontrado');
        }
      }

      const productIds = [...new Set(dto.items.map((item) => item.productId))];
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, businessId },
      });
      const productById = new Map(
        products.map((product) => [product.id, product]),
      );

      let total = new Prisma.Decimal(0);
      const itemsData: {
        productId: string;
        quantity: number;
        unitPrice: Prisma.Decimal;
      }[] = [];

      for (const item of dto.items) {
        const product = productById.get(item.productId);
        if (!product) {
          throw new NotFoundException(
            `Produto ${item.productId} não encontrado`,
          );
        }

        const decremented = await tx.product.updateMany({
          where: {
            id: item.productId,
            businessId,
            stock: { gte: item.quantity },
          },
          data: { stock: { decrement: item.quantity } },
        });
        if (decremented.count === 0) {
          throw new ConflictException(
            `Estoque insuficiente para o produto "${product.name}"`,
          );
        }

        total = total.plus(product.price.times(item.quantity));
        itemsData.push({
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: product.price,
        });
      }

      return tx.sale.create({
        data: {
          businessId,
          customerId: dto.customerId ?? null,
          total,
          paymentType: dto.paymentType,
          items: { create: itemsData },
        },
        include: { items: { include: { product: true } } },
      });
    });

    return this.toDto(sale);
  }

  async findAll(
    businessId: string,
    query: ListSalesQueryDto,
  ): Promise<PaginatedResult<SaleDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.SaleWhereInput = {
      businessId,
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { items: { include: { product: true } } },
      }),
      this.prisma.sale.count({ where }),
    ]);

    return {
      items: items.map((sale) => this.toDto(sale)),
      total,
      page,
      limit,
    };
  }

  async findOne(businessId: string, id: string): Promise<SaleDto> {
    const sale = await this.prisma.sale.findFirst({
      where: { id, businessId },
      include: { items: { include: { product: true } } },
    });
    if (!sale) {
      throw new NotFoundException('Venda não encontrada');
    }
    return this.toDto(sale);
  }

  private toDto(sale: SaleWithItems): SaleDto {
    return {
      id: sale.id,
      customerId: sale.customerId,
      total: Number(sale.total),
      paymentType: sale.paymentType,
      createdAt: sale.createdAt,
      items: sale.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.product.name,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
      })),
    };
  }
}
