import { Injectable, NotFoundException } from '@nestjs/common';
import { OtherRevenue } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/pagination.interface';
import { CreateOtherRevenueDto } from './dto/create-other-revenue.dto';
import { UpdateOtherRevenueDto } from './dto/update-other-revenue.dto';
import { ListOtherRevenuesQueryDto } from './dto/list-other-revenues-query.dto';

export interface OtherRevenueDto {
  id: string;
  description: string;
  amount: number;
  createdAt: Date;
}

@Injectable()
export class OtherRevenuesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    businessId: string,
    dto: CreateOtherRevenueDto,
  ): Promise<OtherRevenueDto> {
    const otherRevenue = await this.prisma.otherRevenue.create({
      data: {
        businessId,
        description: dto.description,
        amount: dto.amount,
      },
    });
    return this.toDto(otherRevenue);
  }

  async findAll(
    businessId: string,
    query: ListOtherRevenuesQueryDto,
  ): Promise<PaginatedResult<OtherRevenueDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = { businessId };

    const [items, total] = await Promise.all([
      this.prisma.otherRevenue.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.otherRevenue.count({ where }),
    ]);

    return {
      items: items.map((otherRevenue) => this.toDto(otherRevenue)),
      total,
      page,
      limit,
    };
  }

  async findOne(businessId: string, id: string): Promise<OtherRevenueDto> {
    const otherRevenue = await this.prisma.otherRevenue.findFirst({
      where: { id, businessId },
    });
    if (!otherRevenue) {
      throw new NotFoundException('Receita não encontrada');
    }
    return this.toDto(otherRevenue);
  }

  async update(
    businessId: string,
    id: string,
    dto: UpdateOtherRevenueDto,
  ): Promise<OtherRevenueDto> {
    await this.assertOwnership(businessId, id);
    const otherRevenue = await this.prisma.otherRevenue.update({
      where: { id },
      data: {
        description: dto.description,
        amount: dto.amount,
      },
    });
    return this.toDto(otherRevenue);
  }

  async remove(businessId: string, id: string): Promise<void> {
    await this.assertOwnership(businessId, id);
    await this.prisma.otherRevenue.delete({ where: { id } });
  }

  private async assertOwnership(businessId: string, id: string) {
    const otherRevenue = await this.prisma.otherRevenue.findFirst({
      where: { id, businessId },
    });
    if (!otherRevenue) {
      throw new NotFoundException('Receita não encontrada');
    }
  }

  private toDto(otherRevenue: OtherRevenue): OtherRevenueDto {
    return {
      id: otherRevenue.id,
      description: otherRevenue.description,
      amount: Number(otherRevenue.amount),
      createdAt: otherRevenue.createdAt,
    };
  }
}
