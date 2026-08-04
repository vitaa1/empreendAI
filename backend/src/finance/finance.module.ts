import { Module } from '@nestjs/common';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { OtherRevenuesController } from './other-revenues.controller';
import { OtherRevenuesService } from './other-revenues.service';
import { IndicatorsController } from './indicators.controller';
import { IndicatorsService } from './indicators.service';

// Os 3 Services são exportados para o AgentModule (tools consultarIndicadores,
// registrarDespesa, registrarReceita). Quem os injetar precisa sempre derivar
// o businessId de uma fonte autenticada (JWT via @CurrentUser(), ou
// config.configurable do agente) — o Service confia no que recebe e filtra
// por ele, nunca valida a origem sozinho.
@Module({
  controllers: [
    ExpensesController,
    OtherRevenuesController,
    IndicatorsController,
  ],
  providers: [ExpensesService, OtherRevenuesService, IndicatorsService],
  exports: [IndicatorsService, ExpensesService, OtherRevenuesService],
})
export class FinanceModule {}
