import {
  AIMessageChunk,
  HumanMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { LLMProvider } from '../llm/llm-provider.interface';
import { createGeneralNode } from './general.node';

function asyncIterableOf<T>(items: T[]): AsyncIterable<T> {
  return {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        next: () =>
          Promise.resolve(
            i < items.length
              ? { value: items[i++], done: false as const }
              : { value: undefined, done: true as const },
          ),
      };
    },
  };
}

describe('createGeneralNode', () => {
  const config = {} as LangGraphRunnableConfig;

  it('responde com o modelo, prefixando o system prompt recebido', async () => {
    const stream = jest
      .fn()
      .mockResolvedValue(
        asyncIterableOf([
          new AIMessageChunk({ content: 'Não sei responder isso.' }),
        ]),
      );
    const llmProvider: LLMProvider = {
      getModel: () => ({ stream }) as unknown as BaseChatModel,
    };
    const node = createGeneralNode(llmProvider, 'Você é o especialista Geral.');
    const messages: BaseMessage[] = [
      new HumanMessage('qual a capital da Mongólia?'),
    ];

    const result = await node({ messages }, config);

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].content).toBe('Não sei responder isso.');
    // O system prompt vai antes do histórico, e nada mais é adicionado —
    // sem tools, sem passo de ReAct: uma chamada e acabou.
    const [calledMessages] = stream.mock.calls[0] as [BaseMessage[]];
    expect(calledMessages).toHaveLength(2);
    expect(calledMessages[0]._getType()).toBe('system');
    expect(calledMessages[0].content).toBe('Você é o especialista Geral.');
    expect(calledMessages[1]).toBe(messages[0]);
  });

  it('repassa o config recebido para o streaming do modelo', async () => {
    const stream = jest
      .fn()
      .mockResolvedValue(
        asyncIterableOf([new AIMessageChunk({ content: 'ok' })]),
      );
    const llmProvider: LLMProvider = {
      getModel: () => ({ stream }) as unknown as BaseChatModel,
    };
    const node = createGeneralNode(llmProvider, 'prompt');

    await node({ messages: [] }, config);

    const [, calledConfig] = stream.mock.calls[0] as [BaseMessage[], unknown];
    expect(calledConfig).toBe(config);
  });

  // Propaga o erro de streamToMessage (já coberto em stream-to-message.spec.ts)
  // — aqui só confirma que o nó não engole a exceção.
  it('propaga o erro quando o stream não emite nenhum chunk', async () => {
    const stream = jest.fn().mockResolvedValue(asyncIterableOf([]));
    const llmProvider: LLMProvider = {
      getModel: () => ({ stream }) as unknown as BaseChatModel,
    };
    const node = createGeneralNode(llmProvider, 'prompt');

    await expect(node({ messages: [] }, config)).rejects.toThrow(
      'O modelo não retornou nenhum conteúdo',
    );
  });
});
