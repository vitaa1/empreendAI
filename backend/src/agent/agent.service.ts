import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { AgentRoute, MessageRole } from '@prisma/client';
import { IterableReadableStream } from '@langchain/core/utils/stream';
// `ai`/`@ai-sdk/langchain` são pacotes ESM-only (sem build CommonJS), e o
// backend compila como CJS — import estático quebra o build (TS1479).
// Os tipos são apagados na compilação, então só as chamadas em runtime
// (toBaseMessages/toUIMessageStream) precisam de import() dinâmico.
import type { UIMessage, UIMessageChunk } from 'ai' with {
  'resolution-mode': 'import',
};
import { MultiAgentGraphFactory } from './graph/multi-agent-graph.factory';
import { ROUTER_STREAM_TAG } from './graph/router.node';
import { tapGraph } from './graph/graph-tap';
import { buildRouteChunk } from './route-part';
import { ConversationsService } from './conversations/conversations.service';
import {
  extractText,
  toLangChainMessages,
} from './conversations/message.mapper';
import { normalizeToolOutput } from './tool-output.mapper';
import { ToolCallCollector } from './conversations/tool-call-collector';

const GENERIC_ERROR_MESSAGE = 'Ocorreu um erro ao processar sua mensagem.';

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    private readonly conversationsService: ConversationsService,
    private readonly graphFactory: MultiAgentGraphFactory,
  ) {}

  async streamChat(
    businessId: string,
    conversationId: string,
    messages: UIMessage[],
  ): Promise<ReadableStream<UIMessageChunk>> {
    const lastMessage = messages[messages.length - 1];
    if (
      !lastMessage ||
      lastMessage.role !== 'user' ||
      !Array.isArray(lastMessage.parts)
    ) {
      throw new BadRequestException('A última mensagem deve ser do usuário');
    }

    await this.conversationsService.ensureConversation(
      businessId,
      conversationId,
    );
    const history = await this.conversationsService.loadHistory(
      businessId,
      conversationId,
    );

    const userText = extractText(lastMessage);
    await this.conversationsService.appendMessage(
      businessId,
      conversationId,
      MessageRole.USER,
      userText,
    );

    const { toBaseMessages, toUIMessageStream } =
      await import('@ai-sdk/langchain');
    const [humanMessage] = await toBaseMessages([lastMessage]);
    // Grafo multiagente: o router escolhe o especialista lá dentro, então
    // nem as tools nem o prompt são decididos aqui.
    const graph = await this.graphFactory.build();
    const graphStream = graph.streamEvents(
      { messages: [...toLangChainMessages(history), humanMessage] },
      { version: 'v2', configurable: { businessId } },
      // Sem isto a decisão de rota — que também é uma chamada de LLM — vira
      // texto no chat, e o usuário recebe a resposta duplicada.
      { excludeTags: [ROUTER_STREAM_TAG] },
    );

    // A rota é decisão de grafo: não é texto nem tool, então o adapter a
    // descartaria. O tap a colhe antes dele e o transform abaixo a injeta
    // no stream como data part.
    let route: AgentRoute | null = null;
    // Acumula o rastro das tools deste turno (nome, argumentos, resultado,
    // latência) a partir dos eventos do grafo. Vai para Message.toolCalls e
    // é o que devolve os carimbos ao frontend depois de um recarregamento.
    const toolCalls = new ToolCallCollector();
    // O gerador vira ReadableStream porque o tipo declarado do adapter só
    // admite AsyncIterable<AIMessageChunk> ou ReadableStream, e um gerador de
    // StreamEvent não é nenhum dos dois (em runtime ele aceita qualquer async
    // iterable — só a tipagem é mais estreita que o contrato real). É o mesmo
    // utilitário que o próprio LangGraph usa para devolver streamEvents, então
    // o que chega ao adapter tem exatamente a forma de antes — e sem cast.
    const uiStream = toUIMessageStream(
      IterableReadableStream.fromAsyncGenerator(
        tapGraph(graphStream, {
          onRoute: (chosen) => {
            route = chosen;
          },
          onTool: (event) => toolCalls.record(event),
          // Log estruturado, mesmo formato das demais observações do
          // agente (ver router.node.ts) — tokens vêm null quando o modelo
          // não reporta usage_metadata (ex.: fakes de teste), o que é
          // esperado, não um erro.
          //
          // "no" (info.node, de metadata.langgraph_node) é o nome do nó que
          // fez a chamada — mas para os especialistas de domínio isso é
          // sempre "agent" (o nó interno do subgrafo ReAct em
          // specialist-graph.factory.ts; o LangGraph reseta essa chave a
          // cada nível de subgrafo). Quem identifica o especialista é
          // "rota", cruzada aqui da mesma variável `route` que o carimbo de
          // rota já usa — o router sempre decide antes de qualquer chamada
          // de especialista/general rodar, então route já está preenchida
          // quando este handler dispara.
          onLlmCall: (info) => {
            this.logger.log(
              JSON.stringify({
                evento: 'llm_call',
                no: info.node,
                rota: route,
                conversationId,
                modelo: info.model,
                latenciaMs: info.latencyMs,
                tokensEntrada: info.inputTokens,
                tokensSaida: info.outputTokens,
              }),
            );
          },
        }),
      ),
    );

    // Não usamos a opção `onFinal` do toUIMessageStream: a lib chama onFinal
    // com o texto parcial mesmo quando o stream termina em erro (e chama de
    // novo, com o mesmo texto, se o próprio onFinal lançar) — isso gravaria
    // uma resposta truncada como se fosse completa, e arrisca duplicar a
    // mensagem no banco. Em vez disso acumulamos o texto e o estado de erro
    // nós mesmos a partir dos chunks já sanitizados, e só persistimos uma
    // vez, no flush() do transform (roda exatamente uma vez, depois de todos
    // os chunks — inclusive um eventual chunk de erro).
    let assistantText = '';
    let hadError = false;

    // O router termina antes de o especialista escrever a primeira palavra,
    // então emitir na primeira oportunidade coloca o carimbo de rota à
    // frente de tudo — mesma ordem que o histórico reconstrói depois do F5.
    let routeEmitted = false;
    const emitRouteOnce = (
      controller: TransformStreamDefaultController<UIMessageChunk>,
    ): void => {
      if (routeEmitted || route === null) return;
      routeEmitted = true;
      controller.enqueue(buildRouteChunk(route));
    };

    return uiStream.pipeThrough(
      new TransformStream<UIMessageChunk, UIMessageChunk>({
        transform: (chunk, controller) => {
          emitRouteOnce(controller);
          if (chunk.type === 'text-delta') {
            assistantText += chunk.delta;
          }
          if (chunk.type === 'tool-output-available') {
            // Desembrulha o ToolMessage cru do LangChain antes de sair pela
            // rede — o cliente lê o objeto de negócio, nunca o wire format.
            // O rastro persistido não passa por aqui: vem dos eventos do
            // grafo, via tapGraph.
            controller.enqueue({
              ...chunk,
              output: normalizeToolOutput(chunk.output),
            });
            return;
          }
          if (chunk.type === 'error') {
            hadError = true;
            // errorText vem cru da lib (mensagem real da exceção — ex.: erro
            // da API do Gemini com URL/versão/modelo). Loga o erro real e
            // substitui o texto antes de sair pela rede.
            this.logger.error(chunk.errorText);
            controller.enqueue({
              type: 'error',
              errorText: GENERIC_ERROR_MESSAGE,
            });
            return;
          }
          controller.enqueue(chunk);
        },
        flush: async () => {
          if (hadError || !assistantText) {
            return;
          }
          await this.conversationsService.appendMessage(
            businessId,
            conversationId,
            MessageRole.ASSISTANT,
            assistantText,
            { toolCalls: toolCalls.toJson(), route },
          );
        },
      }),
    );
  }
}
