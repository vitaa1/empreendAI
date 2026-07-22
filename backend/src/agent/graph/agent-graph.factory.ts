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
import { LLM_PROVIDER, type LLMProvider } from '../llm/llm-provider.interface';

type AgentState = typeof MessagesAnnotation.State;

function shouldContinue(state: AgentState): 'tools' | typeof END {
  const lastMessage = state.messages[state.messages.length - 1];
  const toolCalls =
    lastMessage && 'tool_calls' in lastMessage
      ? lastMessage.tool_calls
      : undefined;
  return Array.isArray(toolCalls) && toolCalls.length > 0 ? 'tools' : END;
}

@Injectable()
export class AgentGraphFactory {
  constructor(
    @Inject(LLM_PROVIDER) private readonly llmProvider: LLMProvider,
  ) {}

  build(tools: StructuredToolInterface[]) {
    const model = this.llmProvider.getModel();
    if (!model.bindTools) {
      throw new Error(
        'O modelo configurado não suporta tool calling (bindTools ausente)',
      );
    }
    const modelWithTools = model.bindTools(tools);
    const toolNode = new ToolNode(tools);

    const agentNode = async (
      state: AgentState,
      config: LangGraphRunnableConfig,
    ) => {
      const response = await modelWithTools.invoke(state.messages, config);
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
