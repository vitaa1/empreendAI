import { AIMessageChunk, HumanMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { streamToMessage } from './stream-to-message';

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

describe('streamToMessage', () => {
  const config = {} as LangGraphRunnableConfig;

  it('concatena os chunks do stream em uma única mensagem final', async () => {
    const stream = jest
      .fn()
      .mockResolvedValue(
        asyncIterableOf([
          new AIMessageChunk({ content: 'Resposta ' }),
          new AIMessageChunk({ content: 'final' }),
        ]),
      );

    const result = await streamToMessage(
      { stream },
      [new HumanMessage('oi')],
      config,
    );

    expect(result.content).toBe('Resposta final');
  });

  it('devolve o único chunk quando o stream emite só um', async () => {
    const stream = jest
      .fn()
      .mockResolvedValue(
        asyncIterableOf([new AIMessageChunk({ content: 'Oi!' })]),
      );

    const result = await streamToMessage({ stream }, [], config);

    expect(result.content).toBe('Oi!');
  });

  // Sem isto, um turno sem nenhum chunk terminaria em silêncio — nem
  // resposta nem erro — porque o state do grafo não mudaria. O erro
  // propaga como evento de erro do streamEvents(), que o AgentService já
  // sabe sanitizar antes de chegar ao usuário.
  it('lança erro quando o stream não emite nenhum chunk', async () => {
    const stream = jest.fn().mockResolvedValue(asyncIterableOf([]));

    await expect(streamToMessage({ stream }, [], config)).rejects.toThrow(
      'O modelo não retornou nenhum conteúdo',
    );
  });

  it('preserva tool_calls concatenados através dos chunks', async () => {
    const stream = jest.fn().mockResolvedValue(
      asyncIterableOf([
        new AIMessageChunk({
          content: '',
          tool_calls: [
            { name: 'minhaTool', args: {}, id: 'call-1', type: 'tool_call' },
          ],
        }),
      ]),
    );

    const result = await streamToMessage({ stream }, [], config);

    expect(result.tool_calls).toEqual([
      { name: 'minhaTool', args: {}, id: 'call-1', type: 'tool_call' },
    ]);
  });

  it('repassa as mensagens e o config recebidos para model.stream', async () => {
    const stream = jest
      .fn()
      .mockResolvedValue(
        asyncIterableOf([new AIMessageChunk({ content: 'ok' })]),
      );
    const messages = [new HumanMessage('pergunta')];

    await streamToMessage({ stream }, messages, config);

    expect(stream).toHaveBeenCalledWith(messages, config);
  });
});
