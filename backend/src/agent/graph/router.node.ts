import { readFileSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { AgentRoute } from '@prisma/client';
import { BaseMessage, SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';
import type { LLMProvider } from '../llm/llm-provider.interface';

// Lido uma vez no load do módulo, como o system_prompt.md — nada de I/O
// de disco por requisição.
export const ROUTER_PROMPT = readFileSync(
  join(__dirname, '..', '..', 'prompts', 'router_prompt.md'),
  'utf-8',
);

// Quantas mensagens do fim da conversa o router enxerga. Roteando só pela
// última, um follow-up como "e o mês passado?" não carrega sinal nenhum de
// domínio e a rota vira sorteio. 4 ≈ 2 turnos: o bastante para herdar o
// assunto sem inflar um prompt que roda a cada mensagem.
export const ROUTER_HISTORY_WINDOW = 4;

// Fallback de qualquer falha de roteamento. ANALYST porque é o único
// especialista sem tool de escrita: uma rota errada pode dar uma resposta
// ruim, mas nunca pode gravar dado errado no negócio do usuário.
const FALLBACK_ROUTE = AgentRoute.ANALYST;

// A decisão de rota é uma chamada de LLM como qualquer outra e, sem isto,
// o streamEvents a reporta com os mesmos eventos on_chat_model_stream do
// especialista — o adapter do Vercel AI SDK converte todos em texto e a
// resposta chega DUPLICADA ao usuário (pego pelo e2e de chat).
// O AgentService passa esta tag em excludeTags, o que filtra na origem, no
// tracer. A tag vai só na chamada do modelo, não no nó: o on_chain_end do
// nó "router" precisa continuar visível, é dele que a rota é lida.
export const ROUTER_STREAM_TAG = 'empreendai:router';

// Nome do nó no grafo pai. Compartilhado com o tapRoute, que identifica por
// ele o on_chain_end de onde a rota é lida.
export const ROUTER_NODE_NAME = 'router';

const routeSchema = z.object({
  route: z
    .enum([
      AgentRoute.FINANCE,
      AgentRoute.SALES,
      AgentRoute.ANALYST,
      AgentRoute.GENERAL,
    ])
    .describe('O especialista que deve atender este turno'),
});

export interface RouterState {
  messages: BaseMessage[];
}

export interface RouteDecision {
  route: AgentRoute;
  fallback: boolean;
}

// Núcleo do roteamento, sem a amarra do formato de retorno que o grafo
// exige (LangGraph só reconhece as chaves declaradas em
// MultiAgentAnnotation — acrescentar `fallback` ali arriscaria não bater
// com o schema de estado). `createRouterNode`, abaixo, é só um wrapper
// fino que descarta `fallback` antes de devolver ao grafo; quem precisa
// da distinção (ex.: scripts/eval-routing.ts, pra não confundir uma
// decisão real com uma cota estourada caindo em ANALYST) usa esta função
// diretamente.
export function createRouteDecider(
  llmProvider: LLMProvider,
): (messages: BaseMessage[]) => Promise<RouteDecision> {
  const logger = new Logger('RouterNode');
  const model = llmProvider.getModel();
  if (!model.withStructuredOutput) {
    throw new Error(
      'O modelo configurado não suporta saída estruturada (withStructuredOutput ausente)',
    );
  }
  // Montado uma vez, fora do nó: o bind do schema não depende do turno.
  const router = model.withStructuredOutput(routeSchema, { name: 'rotear' });

  return async (messages) => {
    const recent = messages.slice(-ROUTER_HISTORY_WINDOW);
    const startedAt = Date.now();

    // Log estruturado do desfecho, sempre — inclusive no fallback. Sem ele,
    // uma degradação sistêmica de roteamento (todo turno caindo em ANALYST
    // porque o structured output parou de funcionar) seria invisível: as
    // respostas continuariam chegando, só que sempre pelo agente errado.
    const decide = (route: AgentRoute, fallback: boolean): RouteDecision => {
      logger.log(
        JSON.stringify({
          evento: 'roteamento',
          rota: route,
          fallback,
          latenciaMs: Date.now() - startedAt,
        }),
      );
      return { route, fallback };
    };

    try {
      const result: unknown = await router.invoke(
        [new SystemMessage(ROUTER_PROMPT), ...recent],
        { tags: [ROUTER_STREAM_TAG] },
      );

      // O withStructuredOutput já valida contra o Zod, mas ele é o tipo de
      // fronteira (saída de LLM) em que confiar na tipagem estática é
      // exatamente o erro — um provider que não valide devolveria qualquer
      // coisa e o addConditionalEdges receberia uma aresta inexistente.
      const parsed = routeSchema.safeParse(result);
      if (!parsed.success) {
        logger.warn(
          `Router devolveu uma rota inválida (${JSON.stringify(result)}); usando ${FALLBACK_ROUTE}`,
        );
        return decide(FALLBACK_ROUTE, true);
      }

      return decide(parsed.data.route, false);
    } catch (error) {
      // Catch-all, não só de parse: o withStructuredOutput padrão do
      // @langchain/core lança quando o modelo responde texto puro em vez de
      // chamar a tool. Se for indisponibilidade real da API, a chamada do
      // próprio especialista falha logo em seguida e cai no tratamento de
      // erro do AgentService — o fallback aqui não esconde outage.
      logger.warn(
        `Falha ao rotear (${error instanceof Error ? error.message : String(error)}); usando ${FALLBACK_ROUTE}`,
      );
      return decide(FALLBACK_ROUTE, true);
    }
  };
}

export function createRouterNode(
  llmProvider: LLMProvider,
): (state: RouterState) => Promise<{ route: AgentRoute }> {
  const decideRoute = createRouteDecider(llmProvider);
  return async (state) => {
    const { route } = await decideRoute(state.messages);
    return { route };
  };
}
