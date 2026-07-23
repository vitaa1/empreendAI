import { Injectable } from '@nestjs/common';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { IndicatorsService } from '../../finance/indicators.service';
import { SalesService } from '../../sales/sales.service';
import { ProductsService } from '../../products/products.service';
import { CustomersService } from '../../customers/customers.service';
import { createConsultarIndicadoresTool } from './consultar-indicadores.tool';
import { createConsultarVendasTool } from './consultar-vendas.tool';
import { createConsultarProdutosTool } from './consultar-produtos.tool';
import { createConsultarClientesTool } from './consultar-clientes.tool';

@Injectable()
export class ToolsProvider {
  constructor(
    private readonly indicatorsService: IndicatorsService,
    private readonly salesService: SalesService,
    private readonly productsService: ProductsService,
    private readonly customersService: CustomersService,
  ) {}

  build(): StructuredToolInterface[] {
    return [
      createConsultarIndicadoresTool(this.indicatorsService),
      createConsultarVendasTool(this.salesService),
      createConsultarProdutosTool(this.productsService),
      createConsultarClientesTool(this.customersService),
    ];
  }
}
