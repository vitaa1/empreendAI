import type { AgentRoute } from '@prisma/client';
import type { UIMessage, UIMessageChunk } from 'ai' with {
  'resolution-mode': 'import',
};

// Data part do protocolo do Vercel AI SDK: `data-<nome>` é o canal para
// informação que não é texto nem tool. A rota entra por aqui em vez de
// virar uma tool falsa — ela é decisão de grafo, não ação de negócio.
export const ROUTE_PART_TYPE = 'data-route';

export interface RouteData {
  route: AgentRoute;
}

// Duas formas do mesmo dado: chunk é o que trafega no stream ao vivo, part
// é o que o histórico reconstrói depois de um F5. Ficam juntas de propósito
// — se divergirem, o carimbo muda de aparência ao recarregar a página.
export function buildRouteChunk(route: AgentRoute): UIMessageChunk {
  return { type: ROUTE_PART_TYPE, data: { route } } as UIMessageChunk;
}

export function buildRoutePart(route: AgentRoute): UIMessage['parts'][number] {
  return {
    type: ROUTE_PART_TYPE,
    data: { route },
  } as UIMessage['parts'][number];
}
