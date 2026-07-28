import { AgentRoute } from '@prisma/client';
import { ROUTER_NODE_NAME } from './router.node';

export interface GraphEvent {
  event: string;
  name?: string;
  data?: { output?: unknown };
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

// Observa a decisão do router sem tocar no fluxo: repassa todos os eventos,
// na ordem, e só avisa por callback quando a rota aparece. Fica ANTES do
// adapter do Vercel AI SDK porque a rota não é texto nem tool — o adapter
// simplesmente a descartaria.
//
// Alternativa rejeitada: registrar uma tool `rotear` e ganhar o carimbo de
// graça. Rota é decisão de grafo, não ação de negócio; isso poluiria
// Message.toolCalls e mentiria no rastro de observabilidade.
export async function* tapRoute<T extends GraphEvent>(
  events: AsyncIterable<T>,
  onRoute: (route: AgentRoute) => void,
): AsyncGenerator<T> {
  for await (const event of events) {
    if (event.event === 'on_chain_end' && event.name === ROUTER_NODE_NAME) {
      const route = extractRoute(event.data?.output);
      if (route) {
        onRoute(route);
      }
    }
    yield event;
  }
}
