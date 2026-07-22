import { ToolRunnableConfig } from '@langchain/core/tools';
import { AgentConfigurable, getBusinessId } from './configurable';

describe('getBusinessId', () => {
  it('retorna o businessId quando presente no config', () => {
    const config: ToolRunnableConfig<AgentConfigurable> = {
      configurable: { businessId: 'biz-1' },
    };

    expect(getBusinessId(config)).toBe('biz-1');
  });

  it('lança erro quando configurable está ausente', () => {
    const config: ToolRunnableConfig<AgentConfigurable> = {};

    expect(() => getBusinessId(config)).toThrow(
      'businessId ausente no config da tool',
    );
  });

  it('lança erro quando businessId está ausente do configurable', () => {
    const config = {
      configurable: {},
    } as ToolRunnableConfig<AgentConfigurable>;

    expect(() => getBusinessId(config)).toThrow(
      'businessId ausente no config da tool',
    );
  });
});
