import { ToolCallCollector } from './tool-call-collector';

describe('ToolCallCollector', () => {
  it('não registra nada quando o turno não usou tool', () => {
    const collector = new ToolCallCollector();

    collector.record({ type: 'text-delta', delta: 'oi' });

    expect(collector.toJson()).toBeNull();
  });

  it('correlaciona entrada e saída pelo toolCallId', () => {
    // O toolName só aparece no chunk de input; output e erro trazem apenas
    // o toolCallId — por isso a correlação é obrigatória.
    const collector = new ToolCallCollector();

    collector.record({
      type: 'tool-input-available',
      toolCallId: 'call-1',
      toolName: 'registrarVenda',
      input: { itens: [{ produtoId: 'p1', quantidade: 2 }] },
    });
    collector.record({
      type: 'tool-output-available',
      toolCallId: 'call-1',
      output: { total: 13 },
    });

    expect(collector.toJson()).toEqual([
      expect.objectContaining({
        toolCallId: 'call-1',
        toolName: 'registrarVenda',
        input: { itens: [{ produtoId: 'p1', quantidade: 2 }] },
        output: { total: 13 },
      }),
    ]);
  });

  it('registra a falha da tool preservando o nome', () => {
    const collector = new ToolCallCollector();

    collector.record({
      type: 'tool-input-available',
      toolCallId: 'call-1',
      toolName: 'registrarVenda',
      input: {},
    });
    collector.record({
      type: 'tool-output-error',
      toolCallId: 'call-1',
      errorText: 'Estoque insuficiente',
    });

    expect(collector.toJson()).toEqual([
      expect.objectContaining({
        toolName: 'registrarVenda',
        errorText: 'Estoque insuficiente',
      }),
    ]);
  });

  it('mede a latência de cada tool', () => {
    let agora = 1000;
    const collector = new ToolCallCollector(() => agora);

    collector.record({
      type: 'tool-input-available',
      toolCallId: 'call-1',
      toolName: 'consultarVendas',
      input: {},
    });
    agora = 1250;
    collector.record({
      type: 'tool-output-available',
      toolCallId: 'call-1',
      output: {},
    });

    expect(collector.toJson()?.[0].latencyMs).toBe(250);
  });

  it('preserva a ordem de execução quando o turno usa várias tools', () => {
    const collector = new ToolCallCollector();

    collector.record({
      type: 'tool-input-available',
      toolCallId: 'call-1',
      toolName: 'buscarConhecimento',
      input: {},
    });
    collector.record({
      type: 'tool-input-available',
      toolCallId: 'call-2',
      toolName: 'consultarIndicadores',
      input: {},
    });
    collector.record({
      type: 'tool-output-available',
      toolCallId: 'call-2',
      output: {},
    });
    collector.record({
      type: 'tool-output-available',
      toolCallId: 'call-1',
      output: {},
    });

    expect(collector.toJson()?.map((call) => call.toolName)).toEqual([
      'buscarConhecimento',
      'consultarIndicadores',
    ]);
  });

  it('ignora saída sem entrada correspondente', () => {
    // Sem o chunk de input não há toolName — registrar um carimbo anônimo
    // seria pior que omitir.
    const collector = new ToolCallCollector();

    collector.record({
      type: 'tool-output-available',
      toolCallId: 'orfao',
      output: {},
    });

    expect(collector.toJson()).toBeNull();
  });
});
