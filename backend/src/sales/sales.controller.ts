import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { CreateReversalDto } from './dto/create-reversal.dto';
import { CreateSaleDto } from './dto/create-sale.dto';
import { ListSalesQueryDto } from './dto/list-sales-query.dto';
import { SalesService } from './sales.service';

@UseGuards(JwtAuthGuard)
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateSaleDto) {
    return this.salesService.create(user.businessId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: JwtPayload, @Query() query: ListSalesQueryDto) {
    return this.salesService.findAll(user.businessId, query);
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.salesService.findOne(user.businessId, id);
  }

  // POST de subrecurso, e não PATCH na venda: a Venda é lançamento imutável
  // (ADR 0002), então corrigir não é editá-la — é criar um Estorno ao lado
  // dela. A URL desenha essa regra.
  //
  // Ela para no item de propósito. O Service identifica o alvo por
  // saleItemId + businessId; um segmento `/sales/:saleId/` a mais seria
  // decorativo e poderia discordar do item informado, sem que nada validasse
  // a divergência.
  //
  // 204 porque `reverseItem` não devolve nada: montar a venda atualizada
  // custaria uma leitura a mais que nem todo cliente quer.
  @Post('items/:saleItemId/reversals')
  @HttpCode(HttpStatus.NO_CONTENT)
  reverseItem(
    @CurrentUser() user: JwtPayload,
    @Param('saleItemId') saleItemId: string,
    @Body() dto: CreateReversalDto,
  ) {
    return this.salesService.reverseItem(
      user.businessId,
      saleItemId,
      dto.quantity,
      dto.reason,
    );
  }
}
