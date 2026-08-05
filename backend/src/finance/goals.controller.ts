import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { MonthParamDto } from './dto/month-param.dto';
import { SetGoalDto } from './dto/set-goal.dto';
import { GoalsService } from './goals.service';

@UseGuards(JwtAuthGuard)
@Controller('finance/goals')
export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  // PUT, e não POST: `set` é um upsert na chave (businessId, month), então a
  // operação é idempotente e o mês identifica o recurso na própria URL.
  // Um POST prometeria criar uma Meta nova a cada chamada — e não há duas
  // metas para o mesmo mês.
  @Put(':month')
  set(
    @CurrentUser() user: JwtPayload,
    @Param() params: MonthParamDto,
    @Body() dto: SetGoalDto,
  ) {
    return this.goalsService.set(
      user.businessId,
      params.month,
      dto.targetRevenue,
    );
  }

  // O progresso é subrecurso da Meta, não da coleção: só faz sentido para um
  // mês específico, que é quem carrega o alvo.
  @Get(':month/progress')
  getProgress(@CurrentUser() user: JwtPayload, @Param() params: MonthParamDto) {
    return this.goalsService.getProgress(user.businessId, params.month);
  }
}
