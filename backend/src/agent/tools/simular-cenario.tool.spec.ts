import { BadRequestException } from '@nestjs/common';
import {
  MAX_CHANGE_PERCENT,
  MIN_CHANGE_PERCENT,
  SimulationService,
} from '../../simulation/simulation.service';
import { createSimularCenarioTool } from './simular-cenario.tool';

describe('createSimularCenarioTool', () => {
  const buildSimulationService = () =>
    ({
      simulateScenario: jest.fn().mockResolvedValue({
        month: '2026-07',
        baseline: {
          grossRevenue: 1200,
          totalExpenses: 600,
          profit: 600,
          profitMargin: 50,
        },
        projected: {
          grossRevenue: 1300,
          totalExpenses: 600,
          profit: 700,
          profitMargin: 53.8,
        },
        difference: {
          grossRevenue: 100,
          totalExpenses: 0,
          profit: 100,
          profitMargin: 3.8,
        },
        assumption: 'Projeção assume volume de vendas constante.',
      }),
    }) as unknown as SimulationService;

  it('chama o SimulationService com o businessId do config e os dados traduzidos do português', async () => {
    const simulationService = buildSimulationService();
    const tool = createSimularCenarioTool(simulationService);

    const result = await tool.invoke(
      { mes: '2026-07', variacaoPrecoPercentual: 10 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(simulationService.simulateScenario).toHaveBeenCalledWith('biz-1', {
      month: '2026-07',
      priceChangePercent: 10,
      expenseChangePercent: undefined,
    });
    expect(result).toEqual(
      expect.objectContaining({
        month: '2026-07',
        assumption: expect.any(String),
      }),
    );
  });

  it('aceita variação de despesa junto ou separada da de preço', async () => {
    const simulationService = buildSimulationService();
    const tool = createSimularCenarioTool(simulationService);

    await tool.invoke(
      { mes: '2026-07', variacaoDespesaPercentual: 20 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(simulationService.simulateScenario).toHaveBeenCalledWith('biz-1', {
      month: '2026-07',
      priceChangePercent: undefined,
      expenseChangePercent: 20,
    });
  });

  // A faixa vem das mesmas constantes que o SimulationService valida (não
  // números duplicados aqui): se um dia divergirem, é este teste que quebra.
  it('rejeita percentual fora da faixa antes de chamar o Service (validação do schema Zod)', async () => {
    const simulationService = buildSimulationService();
    const tool = createSimularCenarioTool(simulationService);

    await expect(
      tool.invoke(
        { mes: '2026-07', variacaoPrecoPercentual: MAX_CHANGE_PERCENT + 1 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    await expect(
      tool.invoke(
        { mes: '2026-07', variacaoPrecoPercentual: MIN_CHANGE_PERCENT - 1 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(simulationService.simulateScenario).not.toHaveBeenCalled();
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const simulationService = buildSimulationService();
    const tool = createSimularCenarioTool(simulationService);

    await expect(
      tool.invoke({ mes: '2026-07', variacaoPrecoPercentual: 10 }, {}),
    ).rejects.toThrow('businessId ausente');
    expect(simulationService.simulateScenario).not.toHaveBeenCalled();
  });

  it('rejeita mês em formato inválido', async () => {
    const simulationService = buildSimulationService();
    const tool = createSimularCenarioTool(simulationService);

    await expect(
      tool.invoke(
        { mes: '2026-13', variacaoPrecoPercentual: 10 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(simulationService.simulateScenario).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const simulationService = {
      simulateScenario: jest
        .fn()
        .mockRejectedValue(new Error('conexão perdida')),
    } as unknown as SimulationService;
    const tool = createSimularCenarioTool(simulationService);

    await expect(
      tool.invoke(
        { mes: '2026-07', variacaoPrecoPercentual: 10 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });

  it('propaga a BadRequestException curada quando nenhum delta é informado', async () => {
    const simulationService = {
      simulateScenario: jest
        .fn()
        .mockRejectedValue(
          new BadRequestException('Informe ao menos uma variação'),
        ),
    } as unknown as SimulationService;
    const tool = createSimularCenarioTool(simulationService);

    await expect(
      tool.invoke(
        { mes: '2026-07' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Informe ao menos uma variação');
  });
});
