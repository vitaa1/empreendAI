import { AgentRoute } from '@prisma/client';
import { ROUTER_NODE_NAME } from './router.node';

export interface GraphEvent {
  event: string;
  name?: string;
  run_id?: string;
  metadata?: Record<string, unknown>;
  data?: { input?: unknown; output?: unknown; error?: unknown };
}

export interface LlmCallInfo {
  // Nome do nó (metadata.langgraph_node), ou null se ausente. Para os
  // especialistas de domínio (finance/sales/analyst) isso é SEMPRE "agent"
  // — o nome do nó interno do subgrafo ReAct (specialist-graph.factory.ts),
  // não a rota: o LangGraph reseta langgraph_node a cada nível de subgrafo
  // (merge raso de config), então o nome do nó pai nunca chega até aqui.
  // Quem quiser saber qual especialista fez a chamada precisa cruzar com a
  // rota decidida pelo router no mesmo turno (é o que agent.service.ts faz).
  node: string | null;
  /** Nome do modelo (metadata.ls_model_name), ou null se ausente. */
  model: string | null;
  latencyMs: number;
  /** null quando o modelo não reporta usage_metadata (ex.: fakes de teste). */
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface GraphTapHandlers {
  onRoute: (route: AgentRoute) => void;
  /** Recebe on_tool_start / on_tool_end / on_tool_error, crus. */
  onTool: (event: GraphEvent) => void;
  /** Uma por chamada de LLM: nó, modelo, latência e tokens (se reportados). */
  onLlmCall: (info: LlmCallInfo) => void;
}

function extractStringMetadata(
  metadata: Record<string, unknown> | undefined,
  key: string,
): string | null {
  const value = metadata?.[key];
  return typeof value === 'string' ? value : null;
}

function extractUsage(output: unknown): {
  inputTokens: number | null;
  outputTokens: number | null;
} {
  const usage =
    typeof output === 'object' && output !== null
      ? (output as { usage_metadata?: unknown }).usage_metadata
      : null;
  if (typeof usage !== 'object' || usage === null) {
    return { inputTokens: null, outputTokens: null };
  }
  const { input_tokens, output_tokens } = usage as {
    input_tokens?: unknown;
    output_tokens?: unknown;
  };
  return {
    inputTokens: typeof input_tokens === 'number' ? input_tokens : null,
    outputTokens: typeof output_tokens === 'number' ? output_tokens : null,
  };
}

function extractRoute(output: unknown): AgentRoute | null {
  if (typeof output !== 'object' || output === null) return null;
  const route = (output as { route?: unknown }).route;
  // Saída de grafo é fronteira: um valor fora do enum viraria um rótulo que
  // o frontend não sabe renderizar e um insert que o Postgres recusa no meio
  // do flush do stream — quando já é tarde para responder outra coisa.
  //
  // Comparação por valor, não `route in AgentRoute`: o AgentRoute gerado pelo
  // Prisma é um objeto literal, e o operador `in` enxerga o protótipo — com
  // ele, "toString" e "constructor" passariam como rotas válidas.
  return typeof route === 'string' &&
    (Object.values(AgentRoute) as string[]).includes(route)
    ? (route as AgentRoute)
    : null;
}

// Observa o que o grafo faz sem tocar no fluxo: repassa todos os eventos, na
// ordem, e avisa por callback o que interessa persistir ou observar — a
// rota escolhida pelo router, o rastro das tools executadas e a latência
// (com tokens, quando o modelo os reporta) de cada chamada de LLM.
//
// Fica ANTES do adapter do Vercel AI SDK de propósito. A rota não é texto
// nem tool, então o adapter a descartaria; e o rastro das tools, se lido dos
// chunks do adapter, fica refém do vocabulário dele — foi exatamente assim
// que os carimbos pararam de ser persistidos (o adapter emite
// "tool-input-start", não "tool-input-available", e nada quebrou visivelmente).
// Os eventos do grafo são o contrato do próprio LangChain e ainda carregam os
// argumentos da tool, que o adapter joga fora.
//
// Alternativa rejeitada para a rota: registrar uma tool `rotear` e ganhar o
// carimbo de graça. Rota é decisão de grafo, não ação de negócio; isso
// poluiria Message.toolCalls e mentiria no rastro de observabilidade.
export async function* tapGraph<T extends GraphEvent>(
  events: AsyncIterable<T>,
  handlers: GraphTapHandlers,
): AsyncGenerator<T> {
  // run_id -> início da chamada, para medir latência e carregar nó/modelo
  // até o on_chat_model_end correspondente chegar. Um Map por chamada de
  // tapGraph (uma por streamChat) — uma chamada que nunca termina (não há
  // evento de erro específico para chat_model, diferente de on_tool_error)
  // deixaria uma entrada órfã aqui, mas o Map inteiro é descartado junto
  // com o generator ao fim da requisição.
  const llmCallStarts = new Map<
    string,
    { startedAt: number; node: string | null; model: string | null }
  >();

  for await (const event of events) {
    if (event.event === 'on_chat_model_start' && event.run_id) {
      llmCallStarts.set(event.run_id, {
        startedAt: Date.now(),
        node: extractStringMetadata(event.metadata, 'langgraph_node'),
        model: extractStringMetadata(event.metadata, 'ls_model_name'),
      });
    }
    if (event.event === 'on_chat_model_end' && event.run_id) {
      const started = llmCallStarts.get(event.run_id);
      if (started) {
        llmCallStarts.delete(event.run_id);
        handlers.onLlmCall({
          node: started.node,
          model: started.model,
          latencyMs: Date.now() - started.startedAt,
          ...extractUsage(event.data?.output),
        });
      }
    }
    if (event.event === 'on_chain_end' && event.name === ROUTER_NODE_NAME) {
      const route = extractRoute(event.data?.output);
      if (route) {
        handlers.onRoute(route);
      }
    }
    if (event.event.startsWith('on_tool_')) {
      handlers.onTool(event);
    }
    yield event;
  }
}
