import { Inject, Injectable } from '@nestjs/common';
import {
  END,
  MessagesAnnotation,
  StateGraph,
  START,
  type LangGraphRunnableConfig,
} from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { SystemMessage } from '@langchain/core/messages';
import { LLM_PROVIDER, type LLMProvider } from '../llm/llm-provider.interface';
import { streamToMessage } from './stream-to-message';

type AgentState = typeof MessagesAnnotation.State;

function shouldContinue(state: AgentState): 'tools' | typeof END {
  const lastMessage = state.messages[state.messages.length - 1];
  const toolCalls =
    lastMessage && 'tool_calls' in lastMessage
      ? lastMessage.tool_calls
      : undefined;
  return Array.isArray(toolCalls) && toolCalls.length > 0 ? 'tools' : END;
}

// Fábrica de subgrafo especialista: cada rota do grafo multiagente (ver
// multi-agent-graph.factory.ts) compila um destes com o seu próprio
// subconjunto de tools e o seu próprio prompt. É o mesmo loop ReAct de
// sempre — o que muda por rota é só o que entra aqui.
@Injectable()
export class SpecialistGraphFactory {
  constructor(
    @Inject(LLM_PROVIDER) private readonly llmProvider: LLMProvider,
  ) {}

  build(tools: StructuredToolInterface[], systemPrompt: string) {
    const model = this.llmProvider.getModel();
    if (!model.bindTools) {
      throw new Error(
        'O modelo configurado não suporta tool calling (bindTools ausente)',
      );
    }
    const modelWithTools = model.bindTools(tools);
    const toolNode = new ToolNode(tools);
    // Construída uma vez por grafo (não por turno do loop ReAct): o prompt
    // do especialista não muda entre uma chamada de tool e a seguinte.
    const systemMessage = new SystemMessage(systemPrompt);

    const agentNode = async (
      state: AgentState,
      config: LangGraphRunnableConfig,
    ) => {
      // O prompt entra aqui, não no estado: no multiagente ele depende da
      // rota, que só é conhecida depois do router — ou seja, já dentro do
      // grafo. Prepender a cada chamada (e não uma vez no estado) também
      // mantém o system na frente durante todo o loop ReAct.
      const response = await streamToMessage(
        modelWithTools,
        [systemMessage, ...state.messages],
        config,
      );
      return { messages: [response] };
    };

    return new StateGraph(MessagesAnnotation)
      .addNode('agent', agentNode)
      .addNode('tools', toolNode)
      .addEdge(START, 'agent')
      .addConditionalEdges('agent', shouldContinue)
      .addEdge('tools', 'agent')
      .compile();
  }
}
