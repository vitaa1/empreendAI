import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Product } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/pagination.interface';
import { PRISMA_FOREIGN_KEY_VIOLATION } from '../common/prisma-error-codes';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ListProductsQueryDto } from './dto/list-products-query.dto';

export interface ProductDto {
  id: string;
  name: string;
  category: string | null;
  price: number;
  stock: number;
  supplier: string | null;
  code: string | null;
}

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(businessId: string, dto: CreateProductDto): Promise<ProductDto> {
    const product = await this.prisma.product.create({
      data: {
        businessId,
        name: dto.name,
        category: dto.category,
        price: dto.price,
        stock: dto.stock ?? 0,
        supplier: dto.supplier,
        code: dto.code,
      },
    });
    return this.toDto(product);
  }

  async findAll(
    businessId: string,
    query: ListProductsQueryDto,
  ): Promise<PaginatedResult<ProductDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.ProductWhereInput = {
      businessId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : {}),
      ...(query.stockBelow !== undefined
        ? { stock: { lt: query.stockBelow } }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: items.map((product) => this.toDto(product)),
      total,
      page,
      limit,
    };
  }

  async findOne(businessId: string, id: string): Promise<ProductDto> {
    const product = await this.prisma.product.findFirst({
      where: { id, businessId },
    });
    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }
    return this.toDto(product);
  }

  async update(
    businessId: string,
    id: string,
    dto: UpdateProductDto,
  ): Promise<ProductDto> {
    await this.assertOwnership(businessId, id);
    const product = await this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name,
        category: dto.category,
        price: dto.price,
        stock: dto.stock,
        supplier: dto.supplier,
        code: dto.code,
      },
    });
    return this.toDto(product);
  }

  async remove(businessId: string, id: string): Promise<void> {
    await this.assertOwnership(businessId, id);
    try {
      await this.prisma.product.delete({ where: { id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PRISMA_FOREIGN_KEY_VIOLATION
      ) {
        throw new ConflictException(
          'Produto possui vendas registradas, não pode ser removido',
        );
      }
      throw error;
    }
  }

  private async assertOwnership(businessId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, businessId },
    });
    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }
  }

  private toDto(product: Product): ProductDto {
    return {
      id: product.id,
      name: product.name,
      category: product.category,
      price: Number(product.price),
      stock: product.stock,
      supplier: product.supplier,
      code: product.code,
    };
  }
}
