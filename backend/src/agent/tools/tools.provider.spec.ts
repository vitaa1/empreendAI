import { IndicatorsService } from '../../finance/indicators.service';
import { ToolsProvider } from './tools.provider';

describe('ToolsProvider', () => {
  it('monta a lista de tools do agente', () => {
    const indicatorsService = {} as IndicatorsService;
    const provider = new ToolsProvider(indicatorsService);

    const tools = provider.build();

    expect(tools).toHaveLength(1);
    expect(tools[0].name).toBe('consultarIndicadores');
  });
});
