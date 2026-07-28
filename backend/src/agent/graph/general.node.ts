import { SystemMessage, type BaseMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type { LLMProvider } from '../llm/llm-provider.interface';
import { streamToMessage } from './stream-to-message';

interface GeneralState {
  messages: BaseMessage[];
}

// Folha do grafo multiagente: responde o que está fora do domínio do negócio.
//
// Nó simples em vez de um subgrafo com tools vazias. `bindTools([])` até é
// seguro no Gemini (o provider descarta array vazio antes de montar a
// requisição), mas o subgrafo carregaria um nó "tools" que nunca pode
// executar — e o grafo passaria a sugerir que o Geral chama tools. Sem
// tools, também não há loop ReAct: uma chamada ao modelo e acabou.
export function createGeneralNode(
  llmProvider: LLMProvider,
  systemPrompt: string,
): (
  state: GeneralState,
  config: LangGraphRunnableConfig,
) => Promise<{ messages: BaseMessage[] }> {
  const model = llmProvider.getModel();
  const systemMessage = new SystemMessage(systemPrompt);

  return async (state, config) => {
    const response = await streamToMessage(
      model,
      [systemMessage, ...state.messages],
      config,
    );
    return { messages: [response] };
  };
}
