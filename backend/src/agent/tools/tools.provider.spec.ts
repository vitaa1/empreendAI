import { Logger } from '@nestjs/common';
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
import { McpToolsProvider } from './mcp-tools.provider';
import {
  READ_ONLY_ROUTES,
  READ_ONLY_TOOL_NAMES,
  ToolsProvider,
} from './tools.provider';

const LOCAL_TOOL_NAMES = [
  'consultarIndicadores',
  'consultarVendas',
  'consultarProdutos',
  'consultarClientes',
  'registrarVenda',
  'estornarVenda',
  'registrarDespesa',
  'registrarReceita',
  'calcularMeta',
  'definirMeta',
  'buscarConhecimento',
  'simularCenario',
];

const MCP_TOOLS = ['consulta_cep', 'consulta_cnpj'];

const ROUTES = [
  AgentRoute.FINANCE,
  AgentRoute.SALES,
  AgentRoute.ANALYST,
  AgentRoute.GENERAL,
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
    {} as GoalsService,
    {} as SalesService,
    {} as ProductsService,
    {} as CustomersService,
    {} as ExpensesService,
    {} as OtherRevenuesService,
    {} as RagService,
    {} as SimulationService,
    mcpToolsProvider,
  );
}

function providerWithFullCatalog(): ToolsProvider {
  return buildProvider(MCP_TOOLS.map(fakeMcpTool));
}

describe('ToolsProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('build (catálogo completo)', () => {
    it('monta as tools locais quando o MCP não oferece nenhuma', async () => {
      const tools = await buildProvider([]).build();

      expect(tools.map((t) => t.name)).toEqual(LOCAL_TOOL_NAMES);
    });

    it('anexa as tools MCP depois das locais', async () => {
      const tools = await providerWithFullCatalog().build();

      expect(tools.map((t) => t.name)).toEqual([
        ...LOCAL_TOOL_NAMES,
        ...MCP_TOOLS,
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

  describe('buildByRoute', () => {
    it('dá ao Financeiro o dinheiro que entra e sai, mais a base de conhecimento', async () => {
      const tools = (await providerWithFullCatalog().buildByRoute())[
        AgentRoute.FINANCE
      ];

      expect(tools.map((t) => t.name)).toEqual([
        'consultarIndicadores',
        'registrarDespesa',
        'registrarReceita',
        'calcularMeta',
        'definirMeta',
        'buscarConhecimento',
      ]);
    });

    it('dá ao Comercial o dia a dia de venda, estoque e cliente, mais as tools MCP', async () => {
      const tools = (await providerWithFullCatalog().buildByRoute())[
        AgentRoute.SALES
      ];

      expect(tools.map((t) => t.name)).toEqual([
        'consultarVendas',
        'consultarProdutos',
        'consultarClientes',
        'registrarVenda',
        'estornarVenda',
        'consulta_cep',
        'consulta_cnpj',
      ]);
    });

    // Somente leitura por construção: é o que sustenta usar ANALYST como
    // fallback do router — uma rota errada nunca grava dado errado.
    // simularCenario não viola essa invariante: SimulationService não
    // persiste nada, é só projeção (ver simulation.service.spec.ts).
    it('dá ao Analista só tools de leitura, incluindo a simulação de cenário', async () => {
      const tools = (await providerWithFullCatalog().buildByRoute())[
        AgentRoute.ANALYST
      ];

      expect(tools.map((t) => t.name)).toEqual([
        'consultarIndicadores',
        'consultarVendas',
        'consultarProdutos',
        'calcularMeta',
        'buscarConhecimento',
        'simularCenario',
      ]);
      // Fail-closed: qualquer tool que não esteja declarada como somente
      // leitura é violação, mesmo que seja desconhecida.
      expect(tools.filter((t) => !READ_ONLY_TOOL_NAMES.has(t.name))).toEqual(
        [],
      );
    });

    it('não dá nenhuma tool ao Geral', async () => {
      const tools = (await providerWithFullCatalog().buildByRoute())[
        AgentRoute.GENERAL
      ];

      expect(tools).toEqual([]);
    });

    // Trava de desempenho: o catálogo é montado UMA vez e particionado. Numa
    // versão anterior havia um método por rota, e cada chamada remontava o
    // catálogo inteiro — as 9 tools locais eram instanciadas 3x por mensagem
    // de chat. Sem este teste, dá para reintroduzir isso sem nada ficar
    // vermelho, e o custo só apareceria sob carga.
    it('consulta o catálogo MCP uma única vez para todas as rotas', async () => {
      const getTools = jest.fn().mockResolvedValue(MCP_TOOLS.map(fakeMcpTool));
      const provider = new ToolsProvider(
        {} as IndicatorsService,
        {} as GoalsService,
        {} as SalesService,
        {} as ProductsService,
        {} as CustomersService,
        {} as ExpensesService,
        {} as OtherRevenuesService,
        {} as RagService,
        {} as SimulationService,
        { getTools } as unknown as McpToolsProvider,
      );

      await provider.buildByRoute();

      expect(getTools).toHaveBeenCalledTimes(1);
    });

    it('devolve todas as rotas do enum, sem faltar nenhuma', async () => {
      const byRoute = await providerWithFullCatalog().buildByRoute();

      expect(Object.keys(byRoute).sort()).toEqual([...ROUTES].sort());
    });

    // Sem isto, adicionar uma tool nova e esquecer de alocá-la a uma rota
    // some com ela do agente em silêncio — o modelo simplesmente nunca a vê.
    it('não deixa nenhuma tool local órfã de rota', async () => {
      const byRoute = await buildProvider([]).buildByRoute();
      const alocadas = new Set<string>();

      for (const route of ROUTES) {
        for (const tool of byRoute[route]) {
          alocadas.add(tool.name);
        }
      }

      expect([...alocadas].sort()).toEqual([...LOCAL_TOOL_NAMES].sort());
    });

    // Um nome errado no mapa cairia como "tool ausente" e passaria batido;
    // o warn é o que separa erro de digitação de servidor MCP fora do ar.
    it('não loga warn quando o catálogo está completo', async () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await providerWithFullCatalog().buildByRoute();

      expect(warnSpy).not.toHaveBeenCalled();
    });

    // Degradação graciosa da Fase 3: mcp-server fora do ar não pode virar
    // erro nem warn — é um estado esperado, não um defeito.
    it('entrega o Comercial só com as locais quando o catálogo MCP vem vazio', async () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      const tools = (await buildProvider([]).buildByRoute())[AgentRoute.SALES];

      expect(tools.map((t) => t.name)).toEqual([
        'consultarVendas',
        'consultarProdutos',
        'consultarClientes',
        'registrarVenda',
        'estornarVenda',
      ]);
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  // A garantia de verdade da invariante: violá-la derruba o boot, não espera
  // alguém rodar o teste certo.
  describe('guarda de rotas somente-leitura', () => {
    it('só permite tools declaradas como somente-leitura nessas rotas', async () => {
      const byRoute = await providerWithFullCatalog().buildByRoute();

      for (const route of READ_ONLY_ROUTES) {
        const offenders = byRoute[route].filter(
          (t) => !READ_ONLY_TOOL_NAMES.has(t.name),
        );
        expect(offenders).toEqual([]);
      }
    });

    it('não declara nenhuma tool de escrita como somente-leitura', () => {
      for (const name of ['registrarVenda', 'estornarVenda', 'definirMeta']) {
        expect(READ_ONLY_TOOL_NAMES.has(name)).toBe(false);
      }
    });
  });
});
