import { Inject, Injectable } from '@nestjs/common';
import { AgentRoute } from '@prisma/client';
import {
  Annotation,
  END,
  MessagesAnnotation,
  StateGraph,
  START,
} from '@langchain/langgraph';
import { LLM_PROVIDER, type LLMProvider } from '../llm/llm-provider.interface';
import { ToolsProvider } from '../tools/tools.provider';
import { buildSpecialistPrompt } from '../../prompts/system-prompt';
import { SpecialistGraphFactory } from './specialist-graph.factory';
import { createRouterNode, ROUTER_NODE_NAME } from './router.node';
import { createGeneralNode } from './general.node';

// Estado do grafo pai: o de sempre (messages) mais a rota escolhida. A rota
// fica no estado, e não numa variável do serviço, porque é ela que a aresta
// condicional lê para decidir o especialista — e é ela que o AgentService
// persiste em Message.route no fim do turno.
export const MultiAgentAnnotation = Annotation.Root({
  ...MessagesAnnotation.spec,
  route: Annotation<AgentRoute>(),
});

// Rotas atendidas por um subgrafo ReAct completo. GENERAL fica de fora: é
// nó folha, sem tools e sem loop (ver general.node.ts).
const SPECIALIST_ROUTES = [
  AgentRoute.FINANCE,
  AgentRoute.SALES,
  AgentRoute.ANALYST,
] as const;

const NODE_BY_ROUTE: Record<AgentRoute, string> = {
  [AgentRoute.FINANCE]: 'finance',
  [AgentRoute.SALES]: 'sales',
  [AgentRoute.ANALYST]: 'analyst',
  [AgentRoute.GENERAL]: 'general',
};

@Injectable()
export class MultiAgentGraphFactory {
  constructor(
    @Inject(LLM_PROVIDER) private readonly llmProvider: LLMProvider,
    private readonly toolsProvider: ToolsProvider,
    private readonly specialistFactory: SpecialistGraphFactory,
  ) {}

  // Async por causa do catálogo de tools — montado UMA vez aqui e
  // particionado por rota, não uma vez por especialista.
  //
  // O grafo compilado não é cacheado entre requisições de propósito:
  // buildSpecialistPrompt embute a data corrente ("Hoje é ..."), que é o que
  // deixa o modelo resolver "esse mês"/"mês passado". Um grafo cacheado
  // congelaria essa data e o agente passaria a errar o mês depois da virada
  // — um bug silencioso e sazonal, pior que o custo de recompilar. Se isso
  // virar gargalo medido, o caminho é tirar a data do prompt (passá-la no
  // estado por turno) antes de cachear, não cachear como está.
  async build() {
    const toolsByRoute = await this.toolsProvider.buildByRoute();
    const specialists = SPECIALIST_ROUTES.map((route) => ({
      route,
      graph: this.specialistFactory.build(
        toolsByRoute[route],
        buildSpecialistPrompt(route),
      ),
    }));

    const graph = new StateGraph(MultiAgentAnnotation)
      .addNode(ROUTER_NODE_NAME, createRouterNode(this.llmProvider))
      .addNode(
        NODE_BY_ROUTE[AgentRoute.GENERAL],
        createGeneralNode(
          this.llmProvider,
          buildSpecialistPrompt(AgentRoute.GENERAL),
        ),
      );

    // Um subgrafo compilado é um RunnableLike, então entra direto como nó —
    // sem wrapper. Ele declara só `messages`; o `route` do estado do pai é
    // ignorado na entrada e preservado na saída.
    for (const { route, graph: specialist } of specialists) {
      graph.addNode(NODE_BY_ROUTE[route], specialist);
    }

    return graph
      .addEdge(START, ROUTER_NODE_NAME)
      .addConditionalEdges(
        ROUTER_NODE_NAME,
        (state: typeof MultiAgentAnnotation.State) =>
          NODE_BY_ROUTE[state.route],
        Object.values(NODE_BY_ROUTE),
      )
      .addEdge(NODE_BY_ROUTE[AgentRoute.FINANCE], END)
      .addEdge(NODE_BY_ROUTE[AgentRoute.SALES], END)
      .addEdge(NODE_BY_ROUTE[AgentRoute.ANALYST], END)
      .addEdge(NODE_BY_ROUTE[AgentRoute.GENERAL], END)
      .compile();
  }
}
