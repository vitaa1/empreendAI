import { Injectable, Logger } from '@nestjs/common';
import { AgentRoute } from '@prisma/client';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { IndicatorsService } from '../../finance/indicators.service';
import { GoalsService } from '../../finance/goals.service';
import { SalesService } from '../../sales/sales.service';
import { ProductsService } from '../../products/products.service';
import { CustomersService } from '../../customers/customers.service';
import { ExpensesService } from '../../finance/expenses.service';
import { OtherRevenuesService } from '../../finance/other-revenues.service';
import { RagService } from '../../rag/rag.service';
import { SimulationService } from '../../simulation/simulation.service';
import { createConsultarIndicadoresTool } from './consultar-indicadores.tool';
import { createConsultarVendasTool } from './consultar-vendas.tool';
import { createConsultarProdutosTool } from './consultar-produtos.tool';
import { createConsultarClientesTool } from './consultar-clientes.tool';
import { createRegistrarVendaTool } from './registrar-venda.tool';
import { createRegistrarDespesaTool } from './registrar-despesa.tool';
import { createRegistrarReceitaTool } from './registrar-receita.tool';
import { createCalcularMetaTool } from './calcular-meta.tool';
import { createDefinirMetaTool } from './definir-meta.tool';
import { createEstornarVendaTool } from './estornar-venda.tool';
import { createBuscarConhecimentoTool } from './buscar-conhecimento.tool';
import { createSimularCenarioTool } from './simular-cenario.tool';
import { McpToolsProvider } from './mcp-tools.provider';

// Tools que chegam pelo catálogo remoto do mcp-server. Ausência aqui é um
// estado esperado (servidor fora do ar ⇒ degradação graciosa da Fase 3),
// não um defeito — por isso elas são declaradas à parte: é o que permite
// distinguir "MCP indisponível" de "nome errado no mapa abaixo", que é bug.
const MCP_TOOL_NAMES: ReadonlySet<string> = new Set([
  'consulta_cep',
  'consulta_cnpj',
]);

// Allowlist de tools comprovadamente somente-leitura. A lista é destas, e não
// das que escrevem, de propósito: assim a guarda abaixo é *fail-closed* — uma
// tool desconhecida (inclusive vinda do MCP) alocada a uma rota somente-leitura
// derruba o boot por padrão, em vez de passar por não estar numa lista de
// escrita que alguém esqueceu de atualizar.
export const READ_ONLY_TOOL_NAMES = new Set<string>([
  'consultarIndicadores',
  'consultarVendas',
  'consultarProdutos',
  'consultarClientes',
  'calcularMeta',
  'buscarConhecimento',
  // Projeta, nunca persiste — ver simulation.service.spec.ts.
  'simularCenario',
  'consulta_cep',
  'consulta_cnpj',
]);

// ANALYST é somente leitura por construção — é o que sustenta usá-lo como
// fallback do router: uma falha de roteamento nunca grava dado errado.
// GENERAL não tem tool nenhuma, então entra de graça.
export const READ_ONLY_ROUTES: readonly AgentRoute[] = [
  AgentRoute.ANALYST,
  AgentRoute.GENERAL,
];

// Alocação de tools por especialista do grafo multiagente. Nomes repetidos
// entre rotas são intencionais onde o domínio realmente se sobrepõe:
// exclusividade artificial deixaria o Analista sem como analisar.
const TOOLS_BY_ROUTE: Record<AgentRoute, readonly string[]> = {
  [AgentRoute.FINANCE]: [
    'consultarIndicadores',
    'registrarDespesa',
    'registrarReceita',
    'calcularMeta',
    // definirMeta escreve, então vive só aqui: pôr uma tool de escrita no
    // ANALYST quebraria a invariante que sustenta o fallback do router.
    'definirMeta',
    'buscarConhecimento',
  ],
  [AgentRoute.SALES]: [
    'consultarVendas',
    'consultarProdutos',
    'consultarClientes',
    'registrarVenda',
    'estornarVenda',
    'consulta_cep',
    'consulta_cnpj',
  ],
  // Somente leitura por construção — é o que sustenta usar ANALYST como
  // fallback do router: uma falha de roteamento nunca grava dado errado.
  // simularCenario não quebra essa invariante: SimulationService projeta,
  // nunca persiste (ver simulation.service.spec.ts).
  [AgentRoute.ANALYST]: [
    'consultarIndicadores',
    'consultarVendas',
    'consultarProdutos',
    'calcularMeta',
    'buscarConhecimento',
    'simularCenario',
  ],
  // Fora do domínio do negócio: sem tool nenhuma, de propósito.
  [AgentRoute.GENERAL]: [],
};

// Roda no import do módulo, ou seja, no boot da aplicação: alocar uma tool de
// escrita numa rota somente-leitura derruba o processo na subida, em vez de
// virar dado gravado por engano depois de um erro de roteamento em produção.
// Falhar aqui é preferível a confiar num teste que alguém pode esquecer de
// atualizar ao adicionar a próxima tool de escrita.
for (const route of READ_ONLY_ROUTES) {
  const offenders = TOOLS_BY_ROUTE[route].filter(
    (name) => !READ_ONLY_TOOL_NAMES.has(name),
  );
  if (offenders.length > 0) {
    throw new Error(
      `Rota somente-leitura ${route} recebeu tool(s) não declarada(s) como somente-leitura: ${offenders.join(', ')}`,
    );
  }
}

@Injectable()
export class ToolsProvider {
  private readonly logger = new Logger(ToolsProvider.name);

  constructor(
    private readonly indicatorsService: IndicatorsService,
    private readonly goalsService: GoalsService,
    private readonly salesService: SalesService,
    private readonly productsService: ProductsService,
    private readonly customersService: CustomersService,
    private readonly expensesService: ExpensesService,
    private readonly otherRevenuesService: OtherRevenuesService,
    private readonly ragService: RagService,
    private readonly simulationService: SimulationService,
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
      createEstornarVendaTool(this.salesService),
      createRegistrarDespesaTool(this.expensesService),
      createRegistrarReceitaTool(this.otherRevenuesService),
      createCalcularMetaTool(this.goalsService),
      createDefinirMetaTool(this.goalsService),
      createBuscarConhecimentoTool(this.ragService),
      createSimularCenarioTool(this.simulationService),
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

  // Catálogo completo particionado por especialista, de uma vez só.
  //
  // Devolve o mapa inteiro (e não uma rota por chamada) porque o único
  // consumidor — o grafo multiagente — sempre precisa de todas: com um
  // método por rota, o catálogo era remontado uma vez para cada uma, ou
  // seja, as 9 tools locais eram instanciadas 3x por mensagem de chat.
  async buildByRoute(): Promise<Record<AgentRoute, StructuredToolInterface[]>> {
    const catalog = new Map(
      (await this.build()).map((tool) => [tool.name, tool]),
    );

    const byRoute = {} as Record<AgentRoute, StructuredToolInterface[]>;
    for (const route of Object.values(AgentRoute)) {
      byRoute[route] = this.selectTools(route, catalog);
    }
    return byRoute;
  }

  private selectTools(
    route: AgentRoute,
    catalog: Map<string, StructuredToolInterface>,
  ): StructuredToolInterface[] {
    const tools: StructuredToolInterface[] = [];
    for (const name of TOOLS_BY_ROUTE[route]) {
      const tool = catalog.get(name);
      if (tool) {
        tools.push(tool);
        continue;
      }
      // Tool MCP ausente é o servidor fora do ar: segue sem ela, em silêncio.
      // Qualquer outro nome ausente é erro de digitação no mapa acima — e
      // esse precisa aparecer, senão a tool some do agente sem nenhum sinal.
      if (!MCP_TOOL_NAMES.has(name)) {
        this.logger.warn(
          `Tool "${name}" alocada à rota ${route} não existe no catálogo`,
        );
      }
    }
    return tools;
  }
}
