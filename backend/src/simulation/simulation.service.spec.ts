import { Test } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { IndicatorsService } from '../finance/indicators.service';
import { SimulationService } from './simulation.service';

const BUSINESS_ID = 'biz-1';

describe('SimulationService', () => {
  let service: SimulationService;
  let indicatorsService: { getRevenueBreakdown: jest.Mock };

  beforeEach(async () => {
    indicatorsService = { getRevenueBreakdown: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        SimulationService,
        { provide: IndicatorsService, useValue: indicatorsService },
      ],
    }).compile();

    service = moduleRef.get(SimulationService);
  });

  it('lança erro quando o mês não está no formato YYYY-MM', async () => {
    await expect(
      service.simulateScenario(BUSINESS_ID, {
        month: '2026-13',
        priceChangePercent: 10,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(indicatorsService.getRevenueBreakdown).not.toHaveBeenCalled();
  });

  it('lança erro quando nenhum delta é informado', async () => {
    await expect(
      service.simulateScenario(BUSINESS_ID, { month: '2026-07' }),
    ).rejects.toThrow(BadRequestException);

    expect(indicatorsService.getRevenueBreakdown).not.toHaveBeenCalled();
  });

  it.each([
    ['priceChangePercent', -101],
    ['priceChangePercent', 501],
    ['expenseChangePercent', -101],
    ['expenseChangePercent', 501],
  ])(
    'lança erro quando %s está fora da faixa permitida (%d)',
    async (field, value) => {
      await expect(
        service.simulateScenario(BUSINESS_ID, {
          month: '2026-07',
          [field]: value,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(indicatorsService.getRevenueBreakdown).not.toHaveBeenCalled();
    },
  );

  it('projeta só a receita de venda reagindo ao aumento de preço, mantendo outras receitas e despesas', async () => {
    indicatorsService.getRevenueBreakdown.mockResolvedValue({
      salesRevenue: 1000,
      otherRevenue: 200,
      totalExpenses: 600,
    });

    const result = await service.simulateScenario(BUSINESS_ID, {
      month: '2026-07',
      priceChangePercent: 10,
    });

    expect(result.baseline).toEqual({
      grossRevenue: 1200,
      totalExpenses: 600,
      profit: 600,
      profitMargin: 50,
    });
    expect(result.projected).toEqual({
      grossRevenue: 1300, // 1000*1.10 + 200, outras receitas inalteradas
      totalExpenses: 600,
      profit: 700,
      profitMargin: 700 / 13, // 700/1300*100
    });
    expect(result.difference.grossRevenue).toBeCloseTo(100);
    expect(result.difference.profit).toBeCloseTo(100);
  });

  it('projeta despesa junto quando expenseChangePercent é informado', async () => {
    indicatorsService.getRevenueBreakdown.mockResolvedValue({
      salesRevenue: 1000,
      otherRevenue: 0,
      totalExpenses: 500,
    });

    const result = await service.simulateScenario(BUSINESS_ID, {
      month: '2026-07',
      expenseChangePercent: 20,
    });

    expect(result.projected.totalExpenses).toBe(600);
    expect(result.projected.grossRevenue).toBe(1000); // preço não mudou
    expect(result.projected.profit).toBe(400);
  });

  it('aceita simular só um dos dois deltas ao mesmo tempo', async () => {
    indicatorsService.getRevenueBreakdown.mockResolvedValue({
      salesRevenue: 500,
      otherRevenue: 0,
      totalExpenses: 300,
    });

    await expect(
      service.simulateScenario(BUSINESS_ID, {
        month: '2026-07',
        priceChangePercent: 5,
      }),
    ).resolves.toBeDefined();
  });

  it('devolve margem 0 quando o faturamento projetado é zero, evitando NaN', async () => {
    indicatorsService.getRevenueBreakdown.mockResolvedValue({
      salesRevenue: 0,
      otherRevenue: 0,
      totalExpenses: 0,
    });

    const result = await service.simulateScenario(BUSINESS_ID, {
      month: '2026-07',
      priceChangePercent: 50,
    });

    expect(result.projected.grossRevenue).toBe(0);
    expect(result.projected.profitMargin).toBe(0);
    expect(result.baseline.profitMargin).toBe(0);
  });

  it('inclui a premissa de volume de vendas constante na resposta', async () => {
    indicatorsService.getRevenueBreakdown.mockResolvedValue({
      salesRevenue: 1000,
      otherRevenue: 0,
      totalExpenses: 500,
    });

    const result = await service.simulateScenario(BUSINESS_ID, {
      month: '2026-07',
      priceChangePercent: 10,
    });

    expect(result.assumption).toMatch(/volume/i);
    expect(result.month).toBe('2026-07');
  });

  // A premissa avisava sobre volume constante, mas não sobre o escopo: o
  // reajuste incide sobre TODA a receita de venda, nunca sobre um produto.
  // Sem isso enunciado, "e se eu aumentar o preço do bolo em 10%?" é
  // respondido com +10% sobre o faturamento inteiro — número muito errado
  // com cara de exato.
  it('enuncia que o reajuste vale para todos os produtos, não para um só', async () => {
    indicatorsService.getRevenueBreakdown.mockResolvedValue({
      salesRevenue: 1000,
      otherRevenue: 0,
      totalExpenses: 500,
    });

    const result = await service.simulateScenario(BUSINESS_ID, {
      month: '2026-07',
      priceChangePercent: 10,
    });

    expect(result.assumption).toMatch(/todos os produtos/i);
  });

  it('busca o breakdown do businessId e mês recebidos', async () => {
    indicatorsService.getRevenueBreakdown.mockResolvedValue({
      salesRevenue: 100,
      otherRevenue: 0,
      totalExpenses: 50,
    });

    await service.simulateScenario(BUSINESS_ID, {
      month: '2026-07',
      priceChangePercent: 10,
    });

    expect(indicatorsService.getRevenueBreakdown).toHaveBeenCalledWith(
      BUSINESS_ID,
      '2026-07',
    );
  });
});
