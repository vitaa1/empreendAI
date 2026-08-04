import { Injectable, NotFoundException } from '@nestjs/common';
import { Expense, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/pagination.interface';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { ListExpensesQueryDto } from './dto/list-expenses-query.dto';

export interface ExpenseDto {
  id: string;
  description: string;
  amount: number;
  category: string | null;
  dueDate: Date | null;
  paid: boolean;
  createdAt: Date;
}

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(businessId: string, dto: CreateExpenseDto): Promise<ExpenseDto> {
    const expense = await this.prisma.expense.create({
      data: {
        businessId,
        description: dto.description,
        amount: dto.amount,
        category: dto.category,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        // Padrão pago: o usuário registra a despesa no momento em que gasta
        // ("gastei 50 no gás"), e nesse fluxo o dinheiro já saiu. Conta a Pagar
        // exige paid: false explícito. Ver docs/adr/0001.
        paid: dto.paid ?? true,
      },
    });
    return this.toDto(expense);
  }

  async findAll(
    businessId: string,
    query: ListExpensesQueryDto,
  ): Promise<PaginatedResult<ExpenseDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.ExpenseWhereInput = {
      businessId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.paid !== undefined ? { paid: query.paid } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.expense.count({ where }),
    ]);

    return {
      items: items.map((expense) => this.toDto(expense)),
      total,
      page,
      limit,
    };
  }

  async findOne(businessId: string, id: string): Promise<ExpenseDto> {
    const expense = await this.prisma.expense.findFirst({
      where: { id, businessId },
    });
    if (!expense) {
      throw new NotFoundException('Despesa não encontrada');
    }
    return this.toDto(expense);
  }

  async update(
    businessId: string,
    id: string,
    dto: UpdateExpenseDto,
  ): Promise<ExpenseDto> {
    await this.assertOwnership(businessId, id);
    const expense = await this.prisma.expense.update({
      where: { id },
      data: {
        description: dto.description,
        amount: dto.amount,
        category: dto.category,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        paid: dto.paid,
      },
    });
    return this.toDto(expense);
  }

  async remove(businessId: string, id: string): Promise<void> {
    await this.assertOwnership(businessId, id);
    await this.prisma.expense.delete({ where: { id } });
  }

  private async assertOwnership(businessId: string, id: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, businessId },
    });
    if (!expense) {
      throw new NotFoundException('Despesa não encontrada');
    }
  }

  private toDto(expense: Expense): ExpenseDto {
    return {
      id: expense.id,
      description: expense.description,
      amount: Number(expense.amount),
      category: expense.category,
      dueDate: expense.dueDate,
      paid: expense.paid,
      createdAt: expense.createdAt,
    };
  }
}
