import { normalizeToolOutput } from './tool-output.mapper';

describe('normalizeToolOutput', () => {
  it('desembrulha o ToolMessage serializado do LangChain, retornando o objeto de negócio real', () => {
    const rawLangChainToolMessage = {
      lc: 1,
      type: 'constructor',
      id: ['langchain_core', 'messages', 'ToolMessage'],
      kwargs: {
        status: 'success',
        content: JSON.stringify({ total: 32.5, paymentType: 'PIX' }),
        tool_call_id: 'abc123',
        name: 'registrarVenda',
      },
    };

    expect(normalizeToolOutput(rawLangChainToolMessage)).toEqual({
      total: 32.5,
      paymentType: 'PIX',
    });
  });

  it('retorna o valor original quando não tem o formato esperado (robustez contra mudança de versão da lib)', () => {
    expect(normalizeToolOutput({ total: 42 })).toEqual({ total: 42 });
    expect(normalizeToolOutput(null)).toBeNull();
    expect(normalizeToolOutput(undefined)).toBeUndefined();
    expect(normalizeToolOutput('texto qualquer')).toBe('texto qualquer');
  });

  it('retorna o valor original quando "content" não é um JSON válido', () => {
    const malformed = { kwargs: { content: 'não é json {' } };

    expect(normalizeToolOutput(malformed)).toBe(malformed);
  });
});
