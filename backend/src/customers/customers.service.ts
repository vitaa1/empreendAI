import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Customer, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/pagination.interface';
import { PRISMA_FOREIGN_KEY_VIOLATION } from '../common/prisma-error-codes';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { ListCustomersQueryDto } from './dto/list-customers-query.dto';

export interface CustomerDto {
  id: string;
  name: string;
  contact: string | null;
  notes: string | null;
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    businessId: string,
    dto: CreateCustomerDto,
  ): Promise<CustomerDto> {
    const customer = await this.prisma.customer.create({
      data: {
        businessId,
        name: dto.name,
        contact: dto.contact,
        notes: dto.notes,
      },
    });
    return this.toDto(customer);
  }

  async findAll(
    businessId: string,
    query: ListCustomersQueryDto,
  ): Promise<PaginatedResult<CustomerDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.CustomerWhereInput = {
      businessId,
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      items: items.map((customer) => this.toDto(customer)),
      total,
      page,
      limit,
    };
  }

  async findOne(businessId: string, id: string): Promise<CustomerDto> {
    const customer = await this.prisma.customer.findFirst({
      where: { id, businessId },
    });
    if (!customer) {
      throw new NotFoundException('Cliente não encontrado');
    }
    return this.toDto(customer);
  }

  async update(
    businessId: string,
    id: string,
    dto: UpdateCustomerDto,
  ): Promise<CustomerDto> {
    await this.assertOwnership(businessId, id);
    const customer = await this.prisma.customer.update({
      where: { id },
      data: {
        name: dto.name,
        contact: dto.contact,
        notes: dto.notes,
      },
    });
    return this.toDto(customer);
  }

  async remove(businessId: string, id: string): Promise<void> {
    await this.assertOwnership(businessId, id);
    try {
      await this.prisma.customer.delete({ where: { id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PRISMA_FOREIGN_KEY_VIOLATION
      ) {
        throw new ConflictException(
          'Cliente possui vendas registradas, não pode ser removido',
        );
      }
      throw error;
    }
  }

  private async assertOwnership(businessId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, businessId },
    });
    if (!customer) {
      throw new NotFoundException('Cliente não encontrado');
    }
  }

  private toDto(customer: Customer): CustomerDto {
    return {
      id: customer.id,
      name: customer.name,
      contact: customer.contact,
      notes: customer.notes,
    };
  }
}
