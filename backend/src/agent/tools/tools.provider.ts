import { Injectable } from '@nestjs/common';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { IndicatorsService } from '../../finance/indicators.service';
import { createConsultarIndicadoresTool } from './consultar-indicadores.tool';

@Injectable()
export class ToolsProvider {
  constructor(private readonly indicatorsService: IndicatorsService) {}

  build(): StructuredToolInterface[] {
    return [createConsultarIndicadoresTool(this.indicatorsService)];
  }
}
