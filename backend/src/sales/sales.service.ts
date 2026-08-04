import {
  BadRequestException,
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
  // Quanto deste item foi estornado. `quantity` continua sendo o registrado
  // originalmente — o estorno não reescreve a venda.
  reversedQuantity: number;
  unitPrice: number;
}

export interface SaleDto {
  id: string;
  customerId: string | null;
  // Valor original da venda. NUNCA muda, nem após estorno: a Venda é
  // lançamento histórico (CONTEXT.md, termo "Venda").
  total: number;
  reversedAmount: number;
  // total - reversedAmount. É este que corresponde ao Faturamento.
  netTotal: number;
  paymentType: string;
  createdAt: Date;
  items: SaleItemDto[];
}

export const MAX_REASON_LENGTH = 255;

type SaleWithItems = Prisma.SaleGetPayload<{
  include: { items: { include: { product: true } } };
}>;

// A Venda nunca é editada nem removida: é lançamento histórico imutável. A
// única correção possível é reverseItem, que não altera a Venda — registra um
// Estorno ao lado dela. Ver docs/adr/0002-estorno-parcial-retroativo.md.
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

  // Estorno: declara que a venda registrou mais do que aconteceu. Não edita a
  // Venda — ela é lançamento imutável. Ver docs/adr/0002 e CONTEXT.md.
  async reverseItem(
    businessId: string,
    saleItemId: string,
    quantity: number,
    reason?: string,
  ): Promise<void> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestException(
        'Quantidade a estornar deve ser um inteiro positivo',
      );
    }
    // Validado aqui, e não só no schema da tool: o Service é a fronteira da
    // regra de negócio, e hoje ele é a única defesa se um dia surgir um
    // segundo chamador (um controller REST, por exemplo).
    if (reason !== undefined && reason.length > MAX_REASON_LENGTH) {
      throw new BadRequestException(
        `Motivo do estorno deve ter no máximo ${MAX_REASON_LENGTH} caracteres`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const item = await tx.saleItem.findFirst({
        where: { id: saleItemId, sale: { businessId } },
        include: { sale: true },
      });
      if (!item) {
        throw new NotFoundException('Item de venda não encontrado');
      }

      // Guarda atômica, mesmo padrão da baixa de estoque em create(): a
      // condição é reavaliada no UPDATE, então dois estornos simultâneos do
      // mesmo item não passam os dois. Uma leitura prévia seguida de INSERT
      // deixaria essa corrida aberta sob READ COMMITTED.
      const guarded = await tx.saleItem.updateMany({
        where: {
          id: saleItemId,
          reversedQuantity: { lte: item.quantity - quantity },
        },
        data: { reversedQuantity: { increment: quantity } },
      });
      if (guarded.count === 0) {
        throw new ConflictException(
          'Quantidade a estornar excede o que resta desta venda',
        );
      }

      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { increment: quantity } },
      });

      await tx.reversal.create({
        data: {
          businessId,
          saleItemId,
          quantity,
          amount: item.unitPrice.times(quantity),
          // O mês que o estorno corrige é o da VENDA, não o de hoje.
          attributedAt: item.sale.createdAt,
          reason: reason ?? null,
        },
      });
    });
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
    // Calculado em memória a partir dos itens que já vieram no include —
    // nenhuma query extra por venda listada.
    const reversedAmount = sale.items.reduce(
      (acc, item) => acc.plus(item.unitPrice.times(item.reversedQuantity)),
      new Prisma.Decimal(0),
    );
    const total = new Prisma.Decimal(sale.total);

    return {
      id: sale.id,
      customerId: sale.customerId,
      total: Number(total),
      reversedAmount: Number(reversedAmount),
      netTotal: Number(total.minus(reversedAmount)),
      paymentType: sale.paymentType,
      createdAt: sale.createdAt,
      items: sale.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.product.name,
        quantity: item.quantity,
        reversedQuantity: item.reversedQuantity,
        unitPrice: Number(item.unitPrice),
      })),
    };
  }
}
