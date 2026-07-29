import { AgentRoute } from '@prisma/client';
import { ROUTER_NODE_NAME } from './router.node';

export interface GraphEvent {
  event: string;
  name?: string;
  run_id?: string;
  data?: { input?: unknown; output?: unknown; error?: unknown };
}

export interface GraphTapHandlers {
  onRoute: (route: AgentRoute) => void;
  /** Recebe on_tool_start / on_tool_end / on_tool_error, crus. */
  onTool: (event: GraphEvent) => void;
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
// ordem, e avisa por callback o que interessa persistir — a rota escolhida
// pelo router e o rastro das tools executadas.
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
  for await (const event of events) {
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
