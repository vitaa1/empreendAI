import { Module } from '@nestjs/common';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { RevenuesController } from './revenues.controller';
import { RevenuesService } from './revenues.service';
import { IndicatorsController } from './indicators.controller';
import { IndicatorsService } from './indicators.service';

@Module({
  controllers: [ExpensesController, RevenuesController, IndicatorsController],
  providers: [ExpensesService, RevenuesService, IndicatorsService],
  exports: [IndicatorsService],
})
export class FinanceModule {}
