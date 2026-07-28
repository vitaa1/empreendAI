import { Injectable, Logger } from '@nestjs/common';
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
import { McpToolsProvider } from './mcp-tools.provider';

@Injectable()
export class ToolsProvider {
  private readonly logger = new Logger(ToolsProvider.name);

  constructor(
    private readonly indicatorsService: IndicatorsService,
    private readonly salesService: SalesService,
    private readonly productsService: ProductsService,
    private readonly customersService: CustomersService,
    private readonly expensesService: ExpensesService,
    private readonly revenuesService: RevenuesService,
    private readonly ragService: RagService,
    private readonly mcpToolsProvider: McpToolsProvider,
  ) {}

  // Async por causa do catálogo MCP (cacheado no McpToolsProvider — depois
  // da primeira conexão isso não custa round-trip nenhum). Com o servidor
  // MCP fora do ar, getTools() devolve [] e o agente segue só com as locais.
  async build(): Promise<StructuredToolInterface[]> {
    const localTools = [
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

    // Set<string> explícito: o TS infere a união literal dos nomes locais,
    // e .has(tool.name) com um nome MCP (string) não compilaria.
    const localNames = new Set<string>(localTools.map((tool) => tool.name));
    // A local vence a colisão: nome duplicado confundiria o bind de tools do
    // modelo, e descartar (com warn) nunca derruba o chat em request time.
    const mcpTools = (await this.mcpToolsProvider.getTools()).filter((tool) => {
      if (localNames.has(tool.name)) {
        this.logger.warn(
          `Tool MCP "${tool.name}" descartada: colide com uma tool local`,
        );
        return false;
      }
      return true;
    });

    return [...localTools, ...mcpTools];
  }
}
