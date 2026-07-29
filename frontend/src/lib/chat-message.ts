import type { UIMessage } from 'ai';

// Espelha o enum AgentRoute do backend. Duplicar os quatro literais aqui é
// mais barato que compartilhar um pacote de tipos entre os workspaces, e o
// custo de divergência é baixo: rota desconhecida simplesmente não vira
// carimbo (ver RouteBadge).
export const ROUTE_VALUES = ['FINANCE', 'SALES', 'ANALYST', 'GENERAL'] as const;

export type AgentRoute = (typeof ROUTE_VALUES)[number];

// Data parts que o backend emite. `data-route` carrega qual especialista
// atendeu o turno — chega no stream ao vivo e também na hidratação do
// histórico, com a mesma forma nos dois casos.
//
// `type` e não `interface`, e sem `extends Record<string, unknown>`: a
// constraint UIDataTypes é satisfeita pela index signature implícita do
// alias, enquanto herdar de Record alargaria as chaves para `string` e
// colapsaria `part.data` de volta para `unknown` no ponto de uso.
export type ChatDataParts = {
  route: { route: AgentRoute };
};

export type ChatUIMessage = UIMessage<unknown, ChatDataParts>;
