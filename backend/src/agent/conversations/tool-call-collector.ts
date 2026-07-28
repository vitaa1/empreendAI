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

// Só os campos que interessam aqui: o tipo real do chunk (UIMessageChunk)
// vem de um pacote ESM-only e é uma união enorme — depender dele nesta
// fronteira traria a interop CJS/ESM para dentro de uma classe que só lê
// três campos.
interface ToolChunkLike {
  type: string;
  toolCallId?: string;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

export class ToolCallCollector {
  // Map preserva a ordem de inserção: as tools aparecem no carimbo na ordem
  // em que o agente as chamou, mesmo que terminem fora de ordem (chamadas
  // paralelas do ToolNode).
  private readonly calls = new Map<string, PersistedToolCall>();
  private readonly startedAt = new Map<string, number>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  record(chunk: ToolChunkLike): void {
    if (!chunk.toolCallId) return;

    if (chunk.type === 'tool-input-available' && chunk.toolName) {
      this.calls.set(chunk.toolCallId, {
        toolCallId: chunk.toolCallId,
        toolName: chunk.toolName,
        input: chunk.input,
      });
      this.startedAt.set(chunk.toolCallId, this.now());
      return;
    }

    // Sem o chunk de input não há toolName, e um carimbo anônimo seria pior
    // que nenhum — a saída órfã é descartada.
    const call = this.calls.get(chunk.toolCallId);
    if (!call) return;

    if (chunk.type === 'tool-output-available') {
      call.output = chunk.output;
    } else if (chunk.type === 'tool-output-error') {
      call.errorText = chunk.errorText;
    } else {
      return;
    }

    const started = this.startedAt.get(chunk.toolCallId);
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
