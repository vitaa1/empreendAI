import { AgentRoute } from '@prisma/client';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { Logger } from '@nestjs/common';
import { LLMProvider } from '../llm/llm-provider.interface';
import {
  createRouteDecider,
  createRouterNode,
  ROUTER_HISTORY_WINDOW,
  ROUTER_PROMPT,
  ROUTER_STREAM_TAG,
} from './router.node';

function buildProvider(withStructuredOutput: jest.Mock): {
  provider: LLMProvider;
  invoke: jest.Mock;
} {
  const fakeModel = { withStructuredOutput } as unknown as BaseChatModel;
  return {
    provider: { getModel: () => fakeModel },
    invoke: withStructuredOutput,
  };
}

function providerReturning(result: unknown): {
  provider: LLMProvider;
  invoke: jest.Mock;
} {
  const invoke = jest.fn().mockResolvedValue(result);
  const withStructuredOutput = jest.fn().mockReturnValue({ invoke });
  const { provider } = buildProvider(withStructuredOutput);
  return { provider, invoke };
}

function providerThrowing(error: Error): LLMProvider {
  const invoke = jest.fn().mockRejectedValue(error);
  const withStructuredOutput = jest.fn().mockReturnValue({ invoke });
  return buildProvider(withStructuredOutput).provider;
}

describe('createRouterNode', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    AgentRoute.FINANCE,
    AgentRoute.SALES,
    AgentRoute.ANALYST,
    AgentRoute.GENERAL,
  ])('devolve a rota %s escolhida pelo modelo', async (route) => {
    const { provider } = providerReturning({ route });
    const node = createRouterNode(provider);

    const state = await node({ messages: [new HumanMessage('oi')] });

    expect(state.route).toBe(route);
  });

  // Sem isto, "e o mês passado?" chega ao router sem nenhum sinal de domínio
  // e a rota vira sorteio. A janela é o que faz o follow-up herdar o turno
  // anterior.
  it(`envia as últimas ${ROUTER_HISTORY_WINDOW} mensagens, não só a última`, async () => {
    const { provider, invoke } = providerReturning({
      route: AgentRoute.FINANCE,
    });
    const node = createRouterNode(provider);

    const messages = [
      new HumanMessage('primeira'),
      new AIMessage('segunda'),
      new HumanMessage('terceira'),
      new AIMessage('quarta'),
      new HumanMessage('quinta'),
      new AIMessage('sexta'),
      new HumanMessage('e o mês passado?'),
    ];

    await node({ messages });

    const enviadas = invoke.mock.calls[0][0] as { content: unknown }[];
    // +1 pela instrução de sistema do router, que vai sempre na frente.
    expect(enviadas).toHaveLength(ROUTER_HISTORY_WINDOW + 1);
    expect(enviadas[enviadas.length - 1].content).toBe('e o mês passado?');
    expect(enviadas.map((m) => m.content)).not.toContain('primeira');
  });

  it('não quebra quando a conversa é mais curta que a janela', async () => {
    const { provider, invoke } = providerReturning({
      route: AgentRoute.SALES,
    });
    const node = createRouterNode(provider);

    const state = await node({ messages: [new HumanMessage('oi')] });

    expect(state.route).toBe(AgentRoute.SALES);
    expect(invoke.mock.calls[0][0]).toHaveLength(2);
  });

  // ANALYST é o fallback porque é o único especialista sem tool de escrita:
  // uma falha de roteamento nunca pode gravar dado errado no negócio.
  it('cai em ANALYST com warn quando o modelo devolve uma rota inválida', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { provider } = providerReturning({ route: 'JURIDICO' });
    const node = createRouterNode(provider);

    const state = await node({ messages: [new HumanMessage('oi')] });

    expect(state.route).toBe(AgentRoute.ANALYST);
    expect(warn).toHaveBeenCalled();
  });

  // Este é o caminho que o e2e de chat exercita: FakeListChatModel responde
  // texto puro, e o withStructuredOutput do @langchain/core lança
  // "No tool calls found in the response". Sem o catch-all, o e2e quebraria.
  it('cai em ANALYST com warn quando a chamada ao modelo lança', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const provider = providerThrowing(
      new Error('No tool calls found in the response.'),
    );
    const node = createRouterNode(provider);

    const state = await node({ messages: [new HumanMessage('oi')] });

    expect(state.route).toBe(AgentRoute.ANALYST);
    expect(warn).toHaveBeenCalled();
  });

  it('cai em ANALYST quando o modelo devolve um payload sem rota', async () => {
    const { provider } = providerReturning({});
    const node = createRouterNode(provider);

    const state = await node({ messages: [new HumanMessage('oi')] });

    expect(state.route).toBe(AgentRoute.ANALYST);
  });

  // A decisão de rota é uma chamada de LLM e, sem esta tag, o streamEvents
  // a reporta com os mesmos eventos do especialista — o adapter converte os
  // dois em texto e o usuário recebe a resposta duplicada.
  it('marca a chamada do modelo com a tag que a exclui do stream do chat', async () => {
    const { provider, invoke } = providerReturning({
      route: AgentRoute.FINANCE,
    });
    const node = createRouterNode(provider);

    await node({ messages: [new HumanMessage('oi')] });

    const config = invoke.mock.calls[0][1] as { tags?: string[] };
    expect(config?.tags).toContain(ROUTER_STREAM_TAG);
  });

  // Sem log de sucesso, uma degradação sistêmica de roteamento (todo turno
  // caindo em ANALYST) seria invisível: as respostas continuariam chegando,
  // só que sempre pelo agente errado.
  it('loga a rota escolhida e a latência em log estruturado', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const { provider } = providerReturning({ route: AgentRoute.SALES });
    const node = createRouterNode(provider);

    await node({ messages: [new HumanMessage('vendi 5 coxinhas')] });

    const registro = JSON.parse(log.mock.calls[0][0] as string) as {
      evento: string;
      rota: string;
      fallback: boolean;
      latenciaMs: number;
    };
    expect(registro.evento).toBe('roteamento');
    expect(registro.rota).toBe(AgentRoute.SALES);
    expect(registro.fallback).toBe(false);
    expect(typeof registro.latenciaMs).toBe('number');
  });

  // O fallback precisa ser distinguível no log: é a diferença entre "o
  // router escolheu ANALYST" e "o router quebrou e caiu em ANALYST".
  it('marca fallback: true no log quando cai no ANALYST', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const provider = providerThrowing(new Error('API fora do ar'));
    const node = createRouterNode(provider);

    await node({ messages: [new HumanMessage('oi')] });

    const registro = JSON.parse(log.mock.calls[0][0] as string) as {
      rota: string;
      fallback: boolean;
    };
    expect(registro.rota).toBe(AgentRoute.ANALYST);
    expect(registro.fallback).toBe(true);
  });

  it('lança erro quando o modelo não suporta saída estruturada', () => {
    const fakeModel = {} as unknown as BaseChatModel;
    const provider: LLMProvider = { getModel: () => fakeModel };

    expect(() => createRouterNode(provider)).toThrow(
      'não suporta saída estruturada',
    );
  });
});

// createRouterNode não expõe se a rota veio de uma decisão real ou do
// fallback — é o formato exato que o grafo espera, e adicionar um campo a
// mais arriscaria não bater com o schema de estado do LangGraph. Quem
// precisa da distinção (o script de avaliação do golden set) usa esta
// função em vez de createRouterNode.
describe('createRouteDecider', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('devolve fallback: false quando o modelo decide de verdade', async () => {
    const { provider } = providerReturning({ route: AgentRoute.FINANCE });
    const decide = createRouteDecider(provider);

    const result = await decide([new HumanMessage('quanto gastei?')]);

    expect(result).toEqual({ route: AgentRoute.FINANCE, fallback: false });
  });

  // É exatamente o caso que corrompeu uma medição real do golden set: a
  // cota do Gemini estourou no meio da execução, createRouterNode absorveu
  // o erro e devolveu ANALYST sem nada distinguir no retorno — quem chama
  // só via isso pelos logs do RouterNode, não pelo valor de retorno.
  it('devolve fallback: true quando a chamada ao modelo lança (ex.: cota estourada)', async () => {
    const provider = providerThrowing(new Error('429 Too Many Requests'));
    const decide = createRouteDecider(provider);

    const result = await decide([new HumanMessage('oi')]);

    expect(result).toEqual({ route: AgentRoute.ANALYST, fallback: true });
  });

  it('devolve fallback: true quando o modelo devolve uma rota fora do enum', async () => {
    const { provider } = providerReturning({ route: 'JURIDICO' });
    const decide = createRouteDecider(provider);

    const result = await decide([new HumanMessage('oi')]);

    expect(result).toEqual({ route: AgentRoute.ANALYST, fallback: true });
  });
});

// O router só acerta o que o prompt descreve. Cada capacidade nova do domínio
// precisa aparecer aqui, senão a intenção correspondente cai em GENERAL.
describe('ROUTER_PROMPT', () => {
  // Escopado à linha da rota SALES de propósito: um match no prompt inteiro
  // passaria se "corrigir" aparecesse em outra rota, dando falsa confiança de
  // que é o Comercial que atende correção de venda.
  it('descreve correção de venda como assunto do Comercial', () => {
    const salesRoute = ROUTER_PROMPT.split('\n').find((line) =>
      line.startsWith('- `SALES`'),
    );
    expect(salesRoute).toBeDefined();
    expect(salesRoute).toMatch(/corrigir|corre(ç|c)(ão|ao)|estorn/i);
  });

  it('traz um exemplo de usuário corrigindo uma venda', () => {
    const salesExamples = ROUTER_PROMPT.split('\n').filter((line) =>
      line.includes('`SALES`'),
    );
    expect(salesExamples.some((line) => /foram|errei|engano/i.test(line))).toBe(
      true,
    );
  });

  it('mantém metas de faturamento no Financeiro', () => {
    expect(ROUTER_PROMPT).toMatch(/metas? de faturamento/i);
  });
});
