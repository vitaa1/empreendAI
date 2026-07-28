import { ToolCallCollector, type ToolGraphEvent } from './tool-call-collector';

function start(runId: string, name: string, args = '{}'): ToolGraphEvent {
  return {
    event: 'on_tool_start',
    name,
    run_id: runId,
    // Shape real do LangGraph: os argumentos chegam aninhados e como string.
    data: { input: { input: args } },
  };
}

function end(runId: string, content: unknown): ToolGraphEvent {
  return {
    event: 'on_tool_end',
    run_id: runId,
    // ToolMessage vivo: o content é a string JSON que a tool devolveu.
    data: { output: { content: JSON.stringify(content) } },
  };
}

describe('ToolCallCollector', () => {
  it('registra nome e argumentos a partir do on_tool_start', () => {
    const collector = new ToolCallCollector();

    collector.record(
      start('run-1', 'consultarIndicadores', '{"mes":"2026-07"}'),
    );

    expect(collector.toJson()).toEqual([
      {
        toolCallId: 'run-1',
        toolName: 'consultarIndicadores',
        input: { mes: '2026-07' },
      },
    ]);
  });

  it('desembrulha o output do ToolMessage para o objeto de negócio', () => {
    const collector = new ToolCallCollector();

    collector.record(start('run-1', 'consultarIndicadores'));
    collector.record(end('run-1', { grossRevenue: 259 }));

    const [call] = collector.toJson()!;
    expect(call.output).toEqual({ grossRevenue: 259 });
  });

  it('mede a latência entre o início e o fim da tool', () => {
    let agora = 1000;
    const collector = new ToolCallCollector(() => agora);

    collector.record(start('run-1', 'consultarVendas'));
    agora = 1042;
    collector.record(end('run-1', {}));

    expect(collector.toJson()![0].latencyMs).toBe(42);
  });

  // O data.error do LangGraph traz a mensagem E o stack completo, com
  // caminhos de arquivo do servidor. Isso é persistido e devolvido ao
  // cliente no histórico — só a primeira linha pode passar.
  it('guarda só a mensagem do erro, nunca o stack trace', () => {
    const collector = new ToolCallCollector();

    collector.record(start('run-1', 'registrarVenda'));
    collector.record({
      event: 'on_tool_error',
      run_id: 'run-1',
      data: {
        error:
          'Estoque insuficiente\n\nError: Estoque insuficiente\n    at tool.name (/home/vita1/empreendAI/backend/src/agent/tools/registrar-venda.tool.ts:12:9)',
      },
    });

    const [call] = collector.toJson()!;
    expect(call.errorText).toBe('Estoque insuficiente');
    expect(call.errorText).not.toContain('/home/');
    expect(call.errorText).not.toContain('at tool');
    expect(call.output).toBeUndefined();
  });

  it('preserva a ordem em que as tools foram chamadas', () => {
    const collector = new ToolCallCollector();

    collector.record(start('run-1', 'consultarProdutos'));
    collector.record(start('run-2', 'consultarClientes'));
    // Termina fora de ordem: o ToolNode executa chamadas em paralelo.
    collector.record(end('run-2', {}));
    collector.record(end('run-1', {}));

    expect(collector.toJson()!.map((c) => c.toolName)).toEqual([
      'consultarProdutos',
      'consultarClientes',
    ]);
  });

  it('descarta desfecho de tool que nunca começou', () => {
    const collector = new ToolCallCollector();

    collector.record(end('orfa', {}));

    expect(collector.toJson()).toBeNull();
  });

  it('ignora eventos que não são de tool', () => {
    const collector = new ToolCallCollector();

    collector.record({ event: 'on_chat_model_stream', run_id: 'run-1' });
    collector.record({
      event: 'on_chain_end',
      run_id: 'run-1',
      name: 'router',
    });

    expect(collector.toJson()).toBeNull();
  });

  it('ignora on_tool_start sem run_id ou sem nome', () => {
    const collector = new ToolCallCollector();

    collector.record({ event: 'on_tool_start', name: 'x', data: {} });
    collector.record({ event: 'on_tool_start', run_id: 'run-1', data: {} });

    expect(collector.toJson()).toBeNull();
  });

  // null e não [] — a coluna é Json opcional e "[]" só polui o banco.
  it('devolve null quando o turno não usou nenhuma tool', () => {
    expect(new ToolCallCollector().toJson()).toBeNull();
  });

  it('mantém os argumentos crus quando não são JSON válido', () => {
    const collector = new ToolCallCollector();

    collector.record(start('run-1', 'consultarVendas', 'não é json'));

    expect(collector.toJson()![0].input).toBe('não é json');
  });
});
