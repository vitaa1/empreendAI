import { normalizeToolOutput } from '../tool-output.mapper';

// Rastro das tools de um turno, persistido em Message.toolCalls. Serve a
// dois propósitos de uma vez: observabilidade (qual tool rodou, com quais
// argumentos, quanto demorou) e reconstrução dos carimbos no frontend
// depois de um recarregamento — sem isso, o histórico volta só com texto e
// as tools executadas somem da tela.
export interface PersistedToolCall {
  toolCallId: string;
  toolName: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  latencyMs?: number;
}

// Eventos do grafo, não chunks do protocolo de UI.
//
// A versão anterior lia os chunks do @ai-sdk/langchain e escutava
// "tool-input-available" — que o adapter, no caminho streamEvents, NUNCA
// emite (ele manda "tool-input-start"). Resultado: nada era persistido e os
// carimbos sumiam no F5, sem nenhum teste falhando. Ler o evento do grafo
// tira essa dependência do vocabulário de chunks de uma lib de terceiros e
// ainda dá acesso aos argumentos, que o adapter descarta.
export interface ToolGraphEvent {
  event: string;
  name?: string;
  run_id?: string;
  data?: { input?: unknown; output?: unknown; error?: unknown };
}

// Os argumentos chegam aninhados e serializados: { input: '{"mes":"..."}' }.
function extractInput(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const inner = (raw as { input?: unknown }).input;
  if (typeof inner !== 'string') return raw;
  try {
    return JSON.parse(inner);
  } catch {
    return inner;
  }
}

// O data.error do LangGraph concatena a mensagem com o stack completo, que
// carrega caminhos de arquivo do servidor. Este texto é persistido e volta
// ao cliente no histórico da conversa — só a primeira linha pode passar.
function extractErrorMessage(raw: unknown): string {
  return String(raw ?? 'Erro na execução da tool').split('\n')[0];
}

export class ToolCallCollector {
  // Map preserva a ordem de inserção: as tools aparecem no carimbo na ordem
  // em que o agente as chamou, mesmo que terminem fora de ordem (chamadas
  // paralelas do ToolNode).
  private readonly calls = new Map<string, PersistedToolCall>();
  private readonly startedAt = new Map<string, number>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  record(event: ToolGraphEvent): void {
    const id = event.run_id;
    if (!id) return;

    if (event.event === 'on_tool_start') {
      // Sem nome não há carimbo possível, e um anônimo seria pior que nenhum.
      if (!event.name) return;
      this.calls.set(id, {
        toolCallId: id,
        toolName: event.name,
        input: extractInput(event.data?.input),
      });
      this.startedAt.set(id, this.now());
      return;
    }

    const call = this.calls.get(id);
    if (!call) return;

    if (event.event === 'on_tool_end') {
      call.output = normalizeToolOutput(event.data?.output);
    } else if (event.event === 'on_tool_error') {
      call.errorText = extractErrorMessage(event.data?.error);
    } else {
      return;
    }

    const started = this.startedAt.get(id);
    if (started !== undefined) {
      call.latencyMs = this.now() - started;
    }
  }

  // null (não lista vazia) quando o turno não usou tool: é o valor gravado
  // na coluna Json opcional, e evita poluir o banco com "[]".
  toJson(): PersistedToolCall[] | null {
    return this.calls.size > 0 ? [...this.calls.values()] : null;
  }
}
