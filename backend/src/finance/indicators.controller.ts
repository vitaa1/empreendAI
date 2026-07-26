import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { IndicatorsQueryDto } from './dto/indicators-query.dto';
import { IndicatorsService } from './indicators.service';

@UseGuards(JwtAuthGuard)
@Controller('finance/indicators')
export class IndicatorsController {
  constructor(private readonly indicatorsService: IndicatorsService) {}

  @Get()
  getIndicators(
    @CurrentUser() user: JwtPayload,
    @Query() query: IndicatorsQueryDto,
  ) {
    return this.indicatorsService.getIndicators(user.businessId, query.month);
  }
}
