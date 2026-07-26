import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { CreateRevenueDto } from './dto/create-revenue.dto';
import { ListRevenuesQueryDto } from './dto/list-revenues-query.dto';
import { UpdateRevenueDto } from './dto/update-revenue.dto';
import { RevenuesService } from './revenues.service';

@UseGuards(JwtAuthGuard)
@Controller('finance/revenues')
export class RevenuesController {
  constructor(private readonly revenuesService: RevenuesService) {}

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateRevenueDto) {
    return this.revenuesService.create(user.businessId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: ListRevenuesQueryDto,
  ) {
    return this.revenuesService.findAll(user.businessId, query);
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.revenuesService.findOne(user.businessId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateRevenueDto,
  ) {
    return this.revenuesService.update(user.businessId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.revenuesService.remove(user.businessId, id);
  }
}
