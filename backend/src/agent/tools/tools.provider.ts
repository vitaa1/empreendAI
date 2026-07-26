import { Injectable } from '@nestjs/common';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { IndicatorsService } from '../../finance/indicators.service';
import { SalesService } from '../../sales/sales.service';
import { ProductsService } from '../../products/products.service';
import { CustomersService } from '../../customers/customers.service';
import { ExpensesService } from '../../finance/expenses.service';
import { RevenuesService } from '../../finance/revenues.service';
import { RagService } from '../../rag/rag.service';
import { createConsultarIndicadoresTool } from './consultar-indicadores.tool';
import { createConsultarVendasTool } from './consultar-vendas.tool';
import { createConsultarProdutosTool } from './consultar-produtos.tool';
import { createConsultarClientesTool } from './consultar-clientes.tool';
import { createRegistrarVendaTool } from './registrar-venda.tool';
import { createRegistrarDespesaTool } from './registrar-despesa.tool';
import { createRegistrarReceitaTool } from './registrar-receita.tool';
import { createCalcularMetaTool } from './calcular-meta.tool';
import { createBuscarConhecimentoTool } from './buscar-conhecimento.tool';

@Injectable()
export class ToolsProvider {
  constructor(
    private readonly indicatorsService: IndicatorsService,
    private readonly salesService: SalesService,
    private readonly productsService: ProductsService,
    private readonly customersService: CustomersService,
    private readonly expensesService: ExpensesService,
    private readonly revenuesService: RevenuesService,
    private readonly ragService: RagService,
  ) {}

  build(): StructuredToolInterface[] {
    return [
      createConsultarIndicadoresTool(this.indicatorsService),
      createConsultarVendasTool(this.salesService),
      createConsultarProdutosTool(this.productsService),
      createConsultarClientesTool(this.customersService),
      createRegistrarVendaTool(this.salesService),
      createRegistrarDespesaTool(this.expensesService),
      createRegistrarReceitaTool(this.revenuesService),
      createCalcularMetaTool(this.indicatorsService),
      createBuscarConhecimentoTool(this.ragService),
    ];
  }
}
