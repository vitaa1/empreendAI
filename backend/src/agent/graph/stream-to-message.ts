import type { Runnable } from '@langchain/core/runnables';
import type { BaseMessage, AIMessageChunk } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';

type StreamingModel = Pick<
  Runnable<BaseMessage[], AIMessageChunk>,
  'stream'
> & {
  stream(
    input: BaseMessage[],
    config?: LangGraphRunnableConfig,
  ): Promise<AsyncIterable<AIMessageChunk>>;
};

// .stream() (não .invoke()) para o graph.streamEvents() do endpoint de chat
// conseguir emitir eventos "on_chat_model_stream" por token — é o que o
// adapter do Vercel AI SDK usa para montar o streaming de texto no cliente.
// Os chunks são concatenados para formar a mensagem final (com tool_calls
// completos) que o grafo espera.
//
// Compartilhado entre o nó "agent" do especialista e o nó "general": os dois
// precisam do mesmo streaming e do mesmo tratamento de resposta vazia; só o
// que muda é ter ou não tools ligadas ao modelo.
export async function streamToMessage(
  model: StreamingModel,
  messages: BaseMessage[],
  config: LangGraphRunnableConfig,
): Promise<AIMessageChunk> {
  const stream = await model.stream(messages, config);
  let response: AIMessageChunk | undefined;
  for await (const chunk of stream) {
    response = response ? response.concat(chunk) : chunk;
  }
  if (!response) {
    // Sem nenhum chunk, o turno terminaria silenciosamente sem resposta do
    // assistente (o state não muda, o grafo finaliza) — o usuário não recebe
    // nem resposta nem erro. Lançar aqui propaga como evento de erro no
    // streamEvents(), que o endpoint de chat já sabe sanitizar/logar.
    throw new Error('O modelo não retornou nenhum conteúdo');
  }
  return response;
}
