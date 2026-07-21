import { Injectable, NotFoundException } from '@nestjs/common';
import { Revenue } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/pagination.interface';
import { CreateRevenueDto } from './dto/create-revenue.dto';
import { UpdateRevenueDto } from './dto/update-revenue.dto';
import { ListRevenuesQueryDto } from './dto/list-revenues-query.dto';

export interface RevenueDto {
  id: string;
  description: string;
  amount: number;
  createdAt: Date;
}

@Injectable()
export class RevenuesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(businessId: string, dto: CreateRevenueDto): Promise<RevenueDto> {
    const revenue = await this.prisma.revenue.create({
      data: {
        businessId,
        description: dto.description,
        amount: dto.amount,
      },
    });
    return this.toDto(revenue);
  }

  async findAll(
    businessId: string,
    query: ListRevenuesQueryDto,
  ): Promise<PaginatedResult<RevenueDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = { businessId };

    const [items, total] = await Promise.all([
      this.prisma.revenue.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.revenue.count({ where }),
    ]);

    return {
      items: items.map((revenue) => this.toDto(revenue)),
      total,
      page,
      limit,
    };
  }

  async findOne(businessId: string, id: string): Promise<RevenueDto> {
    const revenue = await this.prisma.revenue.findFirst({
      where: { id, businessId },
    });
    if (!revenue) {
      throw new NotFoundException('Receita não encontrada');
    }
    return this.toDto(revenue);
  }

  async update(
    businessId: string,
    id: string,
    dto: UpdateRevenueDto,
  ): Promise<RevenueDto> {
    await this.assertOwnership(businessId, id);
    const revenue = await this.prisma.revenue.update({
      where: { id },
      data: {
        description: dto.description,
        amount: dto.amount,
      },
    });
    return this.toDto(revenue);
  }

  async remove(businessId: string, id: string): Promise<void> {
    await this.assertOwnership(businessId, id);
    await this.prisma.revenue.delete({ where: { id } });
  }

  private async assertOwnership(businessId: string, id: string) {
    const revenue = await this.prisma.revenue.findFirst({
      where: { id, businessId },
    });
    if (!revenue) {
      throw new NotFoundException('Receita não encontrada');
    }
  }

  private toDto(revenue: Revenue): RevenueDto {
    return {
      id: revenue.id,
      description: revenue.description,
      amount: Number(revenue.amount),
      createdAt: revenue.createdAt,
    };
  }
}
