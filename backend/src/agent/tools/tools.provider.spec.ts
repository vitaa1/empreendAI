import { IndicatorsService } from '../../finance/indicators.service';
import { SalesService } from '../../sales/sales.service';
import { ProductsService } from '../../products/products.service';
import { CustomersService } from '../../customers/customers.service';
import { ExpensesService } from '../../finance/expenses.service';
import { RevenuesService } from '../../finance/revenues.service';
import { RagService } from '../../rag/rag.service';
import { ToolsProvider } from './tools.provider';

describe('ToolsProvider', () => {
  it('monta a lista de tools do agente', () => {
    const provider = new ToolsProvider(
      {} as IndicatorsService,
      {} as SalesService,
      {} as ProductsService,
      {} as CustomersService,
      {} as ExpensesService,
      {} as RevenuesService,
      {} as RagService,
    );

    const tools = provider.build();

    expect(tools.map((t) => t.name)).toEqual([
      'consultarIndicadores',
      'consultarVendas',
      'consultarProdutos',
      'consultarClientes',
      'registrarVenda',
      'registrarDespesa',
      'registrarReceita',
      'calcularMeta',
      'buscarConhecimento',
    ]);
  });
});
