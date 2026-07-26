import { AIMessageChunk, HumanMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { z } from 'zod';
import { LLMProvider } from '../llm/llm-provider.interface';
import { AgentGraphFactory } from './agent-graph.factory';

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

describe('AgentGraphFactory', () => {
  it('roda o loop ReAct: agent chama a tool, tool responde, agent finaliza', async () => {
    const stream = jest
      .fn()
      .mockResolvedValueOnce(
        asyncIterableOf([
          new AIMessageChunk({
            content: '',
            tool_calls: [
              { name: 'fake_tool', args: {}, id: 'call-1', type: 'tool_call' },
            ],
          }),
        ]),
      )
      // Duas partes, para provar que os chunks são concatenados (não só o
      // primeiro é usado) ao formar a mensagem final.
      .mockResolvedValueOnce(
        asyncIterableOf([
          new AIMessageChunk({ content: 'Resposta ' }),
          new AIMessageChunk({ content: 'final' }),
        ]),
      );

    const bindTools = jest.fn().mockReturnValue({ stream });
    const fakeModel = { bindTools } as unknown as BaseChatModel;
    const llmProvider: LLMProvider = { getModel: () => fakeModel };

    const fakeTool = tool(async () => 'resultado da tool', {
      name: 'fake_tool',
      description: 'tool fake para teste do grafo',
      schema: z.object({}),
    });

    const factory = new AgentGraphFactory(llmProvider);
    const graph = factory.build([fakeTool]);

    const result = await graph.invoke(
      { messages: [new HumanMessage('oi')] },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(stream).toHaveBeenCalledTimes(2);
    const lastMessage = result.messages[result.messages.length - 1];
    expect(lastMessage.content).toBe('Resposta final');

    // O config repassado ao modelo precisa carregar o mesmo businessId
    // recebido pelo grafo — é o que propaga callbacks/streaming/cancelamento
    // da invocação do LLM para fora do node "agent".
    const configArg = stream.mock.calls[0][1] as {
      configurable?: { businessId?: string };
    };
    expect(configArg?.configurable?.businessId).toBe('biz-1');
  });

  it('finaliza direto quando a primeira resposta do modelo não pede tool', async () => {
    const stream = jest
      .fn()
      .mockResolvedValueOnce(
        asyncIterableOf([
          new AIMessageChunk({ content: 'Oi! Como posso ajudar?' }),
        ]),
      );
    const bindTools = jest.fn().mockReturnValue({ stream });
    const fakeModel = { bindTools } as unknown as BaseChatModel;
    const llmProvider: LLMProvider = { getModel: () => fakeModel };

    const factory = new AgentGraphFactory(llmProvider);
    const graph = factory.build([]);

    const result = await graph.invoke(
      { messages: [new HumanMessage('oi')] },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(stream).toHaveBeenCalledTimes(1);
    expect(result.messages[result.messages.length - 1].content).toBe(
      'Oi! Como posso ajudar?',
    );
  });

  it('lança erro quando o modelo não retorna nenhum chunk', async () => {
    const stream = jest.fn().mockResolvedValueOnce(asyncIterableOf([]));
    const bindTools = jest.fn().mockReturnValue({ stream });
    const fakeModel = { bindTools } as unknown as BaseChatModel;
    const llmProvider: LLMProvider = { getModel: () => fakeModel };

    const factory = new AgentGraphFactory(llmProvider);
    const graph = factory.build([]);

    await expect(
      graph.invoke(
        { messages: [new HumanMessage('oi')] },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('O modelo não retornou nenhum conteúdo');
  });

  it('captura erro lançado pela tool (ex.: estoque insuficiente) e converte em ToolMessage de erro, sem derrubar o grafo', async () => {
    // Não é lógica nossa — é o comportamento padrão do ToolNode prebuilt
    // (handleToolErrors: true, confirmado no código-fonte do
    // @langchain/langgraph). Este teste prova que as tools de escrita
    // (registrarVenda etc.), que propagam exceções do Service (ex.:
    // ConflictException por estoque insuficiente), não derrubam o grafo —
    // o modelo recebe o erro como uma ToolMessage e decide como reagir.
    const stream = jest
      .fn()
      .mockResolvedValueOnce(
        asyncIterableOf([
          new AIMessageChunk({
            content: '',
            tool_calls: [
              { name: 'falha_tool', args: {}, id: 'call-1', type: 'tool_call' },
            ],
          }),
        ]),
      )
      .mockResolvedValueOnce(
        asyncIterableOf([
          new AIMessageChunk({ content: 'Não consegui completar a ação.' }),
        ]),
      );

    const bindTools = jest.fn().mockReturnValue({ stream });
    const fakeModel = { bindTools } as unknown as BaseChatModel;
    const llmProvider: LLMProvider = { getModel: () => fakeModel };

    const falhaTool = tool(
      async () => {
        throw new Error('Estoque insuficiente para o produto "Coxinha"');
      },
      {
        name: 'falha_tool',
        description: 'tool fake que sempre lança erro',
        schema: z.object({}),
      },
    );

    const factory = new AgentGraphFactory(llmProvider);
    const graph = factory.build([falhaTool]);

    const result = await graph.invoke(
      { messages: [new HumanMessage('vende 999 coxinhas')] },
      { configurable: { businessId: 'biz-1' } },
    );

    const toolMessage = result.messages.find((m) => m.getType() === 'tool');
    expect(toolMessage?.content).toContain('Estoque insuficiente');
    expect(stream).toHaveBeenCalledTimes(2);
    expect(result.messages[result.messages.length - 1].content).toBe(
      'Não consegui completar a ação.',
    );
  });

  it('lança erro quando o modelo não suporta bindTools', () => {
    const fakeModel = {} as unknown as BaseChatModel;
    const llmProvider: LLMProvider = { getModel: () => fakeModel };

    const factory = new AgentGraphFactory(llmProvider);

    expect(() => factory.build([])).toThrow('não suporta tool calling');
  });
});
