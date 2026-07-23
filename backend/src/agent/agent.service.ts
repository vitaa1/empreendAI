import { BadRequestException, Injectable } from '@nestjs/common';
import { MessageRole } from '@prisma/client';
// `ai`/`@ai-sdk/langchain` são pacotes ESM-only (sem build CommonJS), e o
// backend compila como CJS — import estático quebra o build (TS1479).
// Os tipos são apagados na compilação, então só as chamadas em runtime
// (toBaseMessages/toUIMessageStream) precisam de import() dinâmico.
import type { UIMessage, UIMessageChunk } from 'ai' with {
  'resolution-mode': 'import',
};
import { AgentGraphFactory } from './graph/agent-graph.factory';
import { ToolsProvider } from './tools/tools.provider';
import { ConversationsService } from './conversations/conversations.service';
import {
  extractText,
  toLangChainMessages,
} from './conversations/message.mapper';

@Injectable()
export class AgentService {
  constructor(
    private readonly conversationsService: ConversationsService,
    private readonly toolsProvider: ToolsProvider,
    private readonly graphFactory: AgentGraphFactory,
  ) {}

  async streamChat(
    businessId: string,
    conversationId: string,
    messages: UIMessage[],
  ): Promise<ReadableStream<UIMessageChunk>> {
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== 'user') {
      throw new BadRequestException('A última mensagem deve ser do usuário');
    }

    await this.conversationsService.ensureConversation(
      businessId,
      conversationId,
    );
    const history = await this.conversationsService.loadHistory(conversationId);

    const userText = extractText(lastMessage);
    await this.conversationsService.appendMessage(
      conversationId,
      MessageRole.USER,
      userText,
    );

    const { toBaseMessages, toUIMessageStream } =
      await import('@ai-sdk/langchain');
    const [humanMessage] = await toBaseMessages([lastMessage]);
    const graph = this.graphFactory.build(this.toolsProvider.build());
    const graphStream = graph.streamEvents(
      { messages: [...toLangChainMessages(history), humanMessage] },
      { version: 'v2', configurable: { businessId } },
    );

    return toUIMessageStream(graphStream, {
      onFinal: async (completion) => {
        await this.conversationsService.appendMessage(
          conversationId,
          MessageRole.ASSISTANT,
          completion,
        );
      },
    });
  }
}
