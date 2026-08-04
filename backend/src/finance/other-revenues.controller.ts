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
import { CreateOtherRevenueDto } from './dto/create-other-revenue.dto';
import { ListOtherRevenuesQueryDto } from './dto/list-other-revenues-query.dto';
import { UpdateOtherRevenueDto } from './dto/update-other-revenue.dto';
import { OtherRevenuesService } from './other-revenues.service';

@UseGuards(JwtAuthGuard)
@Controller('finance/other-revenues')
export class OtherRevenuesController {
  constructor(private readonly otherRevenuesService: OtherRevenuesService) {}

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateOtherRevenueDto) {
    return this.otherRevenuesService.create(user.businessId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: ListOtherRevenuesQueryDto,
  ) {
    return this.otherRevenuesService.findAll(user.businessId, query);
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.otherRevenuesService.findOne(user.businessId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateOtherRevenueDto,
  ) {
    return this.otherRevenuesService.update(user.businessId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.otherRevenuesService.remove(user.businessId, id);
  }
}
