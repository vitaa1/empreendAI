import { ToolMessage } from '@langchain/core/messages';
import { normalizeToolOutput } from './tool-output.mapper';

describe('normalizeToolOutput', () => {
  it('desembrulha uma instância real de ToolMessage (objeto vivo, não serializado)', () => {
    // Este é o formato real de chunk.output em runtime: uma instância viva
    // de ToolMessage, com "content" como propriedade direta — NÃO o
    // { kwargs: { content } } que só existe quando a instância passa por
    // JSON.stringify (via Serializable.toJSON(), disparado só na hora de
    // escrever os bytes da resposta SSE). Testar só contra um objeto plano
    // com essa forma já serializada mascarava o bug: a checagem original
    // (record?.kwargs?.content) nunca batia com a instância viva, então a
    // normalização nunca rodava de verdade, pra tool nenhuma.
    const toolMessage = new ToolMessage({
      content: JSON.stringify({ total: 32.5, paymentType: 'PIX' }),
      tool_call_id: 'abc123',
      name: 'registrarVenda',
    });

    expect(normalizeToolOutput(toolMessage)).toEqual({
      total: 32.5,
      paymentType: 'PIX',
    });
  });

  it('desembrulha o ToolMessage já serializado (formato { kwargs: { content } }), como defesa contra mudança de versão da lib', () => {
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
