import { ProductsService } from '../products/products.service';
import { IndicatorsService } from '../finance/indicators.service';
import { SuggestionType } from './enums/suggestion-type.enum';
import { LOW_STOCK_THRESHOLD, SuggestionsService } from './suggestions.service';

const BUSINESS_ID = 'biz-1';

function buildService(overrides: {
  lowStockItems?: { id: string; name: string; stock: number }[];
  lowStockTotal?: number;
  profit?: number;
}) {
  const productsService = {
    findAll: jest.fn().mockResolvedValue({
      items: overrides.lowStockItems ?? [],
      total: overrides.lowStockTotal ?? overrides.lowStockItems?.length ?? 0,
      page: 1,
      limit: 5,
    }),
  } as unknown as ProductsService;

  const indicatorsService = {
    getIndicators: jest.fn().mockResolvedValue({
      month: '2026-07',
      grossRevenue: 1000,
      totalExpenses: 1000 - (overrides.profit ?? 0),
      profit: overrides.profit ?? 0,
      profitMargin: 0,
    }),
  } as unknown as IndicatorsService;

  return {
    service: new SuggestionsService(productsService, indicatorsService),
    productsService,
    indicatorsService,
  };
}

describe('SuggestionsService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-15T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('não sugere nada quando o negócio está saudável', async () => {
    const { service } = buildService({ lowStockItems: [], profit: 500 });

    await expect(service.getSuggestions(BUSINESS_ID)).resolves.toEqual([]);
  });

  it('consulta produtos abaixo do limiar de estoque e o mês corrente em UTC', async () => {
    const { service, productsService, indicatorsService } = buildService({});

    await service.getSuggestions(BUSINESS_ID);

    expect(productsService.findAll).toHaveBeenCalledWith(
      BUSINESS_ID,
      expect.objectContaining({ stockBelow: LOW_STOCK_THRESHOLD }),
    );
    expect(indicatorsService.getIndicators).toHaveBeenCalledWith(
      BUSINESS_ID,
      '2026-07',
    );
  });

  it('sugere reposição quando há produto com estoque baixo, citando o produto', async () => {
    const { service } = buildService({
      lowStockItems: [{ id: 'p1', name: 'Coxinha', stock: 2 }],
      lowStockTotal: 1,
      profit: 500,
    });

    const [sugestao, ...resto] = await service.getSuggestions(BUSINESS_ID);

    expect(resto).toHaveLength(0);
    expect(sugestao.type).toBe(SuggestionType.LOW_STOCK);
    expect(sugestao.description).toContain('Coxinha');
    // O prompt é o texto que vai pro chat no clique — o React não monta frase.
    expect(sugestao.prompt.length).toBeGreaterThan(0);
  });

  it('resume a contagem quando há mais produtos em falta do que os listados', async () => {
    const { service } = buildService({
      lowStockItems: [
        { id: 'p1', name: 'Coxinha', stock: 2 },
        { id: 'p2', name: 'Refrigerante', stock: 1 },
      ],
      lowStockTotal: 7,
      profit: 500,
    });

    const [sugestao] = await service.getSuggestions(BUSINESS_ID);

    expect(sugestao.description).toContain('7');
  });

  it('sugere revisar despesas quando o lucro do mês está negativo', async () => {
    const { service } = buildService({ lowStockItems: [], profit: -250 });

    const [sugestao] = await service.getSuggestions(BUSINESS_ID);

    expect(sugestao.type).toBe(SuggestionType.NEGATIVE_PROFIT);
    expect(sugestao.prompt.length).toBeGreaterThan(0);
  });

  it('não sugere revisar despesas quando o lucro é exatamente zero', async () => {
    // Mês zerado (negócio novo, sem lançamento) não é prejuízo — sugerir
    // "revise suas despesas" aqui seria alarme falso.
    const { service } = buildService({ lowStockItems: [], profit: 0 });

    await expect(service.getSuggestions(BUSINESS_ID)).resolves.toEqual([]);
  });

  it('devolve as duas sugestões quando os dois problemas coexistem', async () => {
    const { service } = buildService({
      lowStockItems: [{ id: 'p1', name: 'Coxinha', stock: 2 }],
      lowStockTotal: 1,
      profit: -250,
    });

    const suggestions = await service.getSuggestions(BUSINESS_ID);

    expect(suggestions.map((s) => s.type)).toEqual([
      SuggestionType.LOW_STOCK,
      SuggestionType.NEGATIVE_PROFIT,
    ]);
  });
});
