import { Logger } from '@nestjs/common';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { IndicatorsService } from '../../finance/indicators.service';
import { SalesService } from '../../sales/sales.service';
import { ProductsService } from '../../products/products.service';
import { CustomersService } from '../../customers/customers.service';
import { ExpensesService } from '../../finance/expenses.service';
import { RevenuesService } from '../../finance/revenues.service';
import { RagService } from '../../rag/rag.service';
import { McpToolsProvider } from './mcp-tools.provider';
import { ToolsProvider } from './tools.provider';

const LOCAL_TOOL_NAMES = [
  'consultarIndicadores',
  'consultarVendas',
  'consultarProdutos',
  'consultarClientes',
  'registrarVenda',
  'registrarDespesa',
  'registrarReceita',
  'calcularMeta',
  'buscarConhecimento',
];

function fakeMcpTool(name: string): StructuredToolInterface {
  return { name } as StructuredToolInterface;
}

function buildProvider(mcpTools: StructuredToolInterface[]): ToolsProvider {
  const mcpToolsProvider = {
    getTools: jest.fn().mockResolvedValue(mcpTools),
  } as unknown as McpToolsProvider;
  return new ToolsProvider(
    {} as IndicatorsService,
    {} as SalesService,
    {} as ProductsService,
    {} as CustomersService,
    {} as ExpensesService,
    {} as RevenuesService,
    {} as RagService,
    mcpToolsProvider,
  );
}

describe('ToolsProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('monta as tools locais quando o MCP não oferece nenhuma', async () => {
    const provider = buildProvider([]);

    const tools = await provider.build();

    expect(tools.map((t) => t.name)).toEqual(LOCAL_TOOL_NAMES);
  });

  it('anexa as tools MCP depois das locais', async () => {
    const provider = buildProvider([
      fakeMcpTool('consulta_cep'),
      fakeMcpTool('consulta_cnpj'),
    ]);

    const tools = await provider.build();

    expect(tools.map((t) => t.name)).toEqual([
      ...LOCAL_TOOL_NAMES,
      'consulta_cep',
      'consulta_cnpj',
    ]);
  });

  it('descarta (com warn) tool MCP cujo nome colide com uma tool local', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const provider = buildProvider([
      fakeMcpTool('consultarVendas'),
      fakeMcpTool('consulta_cep'),
    ]);

    const tools = await provider.build();

    // A local vence: colisão nunca pode derrubar o chat em request time.
    expect(tools.map((t) => t.name)).toEqual([
      ...LOCAL_TOOL_NAMES,
      'consulta_cep',
    ]);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('consultarVendas');
  });
});
