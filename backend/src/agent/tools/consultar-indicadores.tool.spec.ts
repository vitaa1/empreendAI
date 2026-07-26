import { IndicatorsService } from '../../finance/indicators.service';
import { createConsultarIndicadoresTool } from './consultar-indicadores.tool';

describe('createConsultarIndicadoresTool', () => {
  it('chama o IndicatorsService com o businessId do config e o mês informado', async () => {
    const indicatorsService = {
      getIndicators: jest.fn().mockResolvedValue({
        month: '2026-07',
        grossRevenue: 250,
        totalExpenses: 70,
        profit: 180,
        profitMargin: 72,
      }),
    } as unknown as IndicatorsService;

    const tool = createConsultarIndicadoresTool(indicatorsService);

    const result = await tool.invoke(
      { mes: '2026-07' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(indicatorsService.getIndicators).toHaveBeenCalledWith(
      'biz-1',
      '2026-07',
    );
    expect(result).toEqual(
      expect.objectContaining({ grossRevenue: 250, profit: 180 }),
    );
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const indicatorsService = {
      getIndicators: jest.fn(),
    } as unknown as IndicatorsService;

    const tool = createConsultarIndicadoresTool(indicatorsService);

    await expect(tool.invoke({ mes: '2026-07' }, {})).rejects.toThrow(
      'businessId ausente',
    );
    expect(indicatorsService.getIndicators).not.toHaveBeenCalled();
  });

  it('rejeita mês em formato inválido (ex.: invertido ou fora do calendário)', async () => {
    const indicatorsService = {
      getIndicators: jest.fn(),
    } as unknown as IndicatorsService;

    const tool = createConsultarIndicadoresTool(indicatorsService);

    await expect(
      tool.invoke(
        { mes: '07-2026' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    await expect(
      tool.invoke(
        { mes: '2026-13' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(indicatorsService.getIndicators).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const indicatorsService = {
      getIndicators: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as IndicatorsService;

    const tool = createConsultarIndicadoresTool(indicatorsService);

    await expect(
      tool.invoke(
        { mes: '2026-07' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
