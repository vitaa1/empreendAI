import { AgentRoute } from '@prisma/client';
import { tapGraph, type GraphEvent } from './graph-tap';

async function* eventsOf(events: GraphEvent[]): AsyncIterable<GraphEvent> {
  for (const event of events) {
    yield event;
  }
}

function routerEnd(output: unknown): GraphEvent {
  return { event: 'on_chain_end', name: 'router', data: { output } };
}

async function drain(events: GraphEvent[]): Promise<{
  seen: GraphEvent[];
  routes: AgentRoute[];
  tools: GraphEvent[];
}> {
  const routes: AgentRoute[] = [];
  const tools: GraphEvent[] = [];
  const seen: GraphEvent[] = [];
  for await (const event of tapGraph(eventsOf(events), {
    onRoute: (r) => routes.push(r),
    onTool: (e) => tools.push(e),
  })) {
    seen.push(event);
  }
  return { seen, routes, tools };
}

describe('tapGraph', () => {
  it('extrai a rota do on_chain_end do nó router', async () => {
    const { routes } = await drain([routerEnd({ route: AgentRoute.SALES })]);

    expect(routes).toEqual([AgentRoute.SALES]);
  });

  // O tap não pode consumir nem reordenar nada: o que sai daqui alimenta o
  // adapter do Vercel AI SDK, que monta o texto do chat.
  it('repassa todos os eventos, na ordem, sem alterá-los', async () => {
    const events: GraphEvent[] = [
      { event: 'on_chain_start', name: 'router' },
      routerEnd({ route: AgentRoute.FINANCE }),
      { event: 'on_chat_model_stream', name: 'modelo' },
      { event: 'on_chain_end', name: 'finance' },
    ];

    const { seen } = await drain(events);

    expect(seen).toEqual(events);
  });

  it('ignora on_chain_end de outros nós', async () => {
    const { routes } = await drain([
      { event: 'on_chain_end', name: 'finance', data: { output: {} } },
      { event: 'on_chain_end', name: 'tools', data: { output: {} } },
    ]);

    expect(routes).toEqual([]);
  });

  // A saída do grafo é fronteira: um valor fora do enum não pode virar
  // rota, senão o frontend recebe um rótulo que não sabe renderizar e o
  // banco recusa o insert no meio do flush do stream.
  it.each([
    ['rota fora do enum', { route: 'JURIDICO' }],
    ['payload sem rota', {}],
    ['output nulo', null],
    ['output não-objeto', 'FINANCE'],
    // AgentRoute é um objeto literal do Prisma client, então `route in
    // AgentRoute` responde true para tudo que vem de Object.prototype —
    // "toString" seria aceito como rota e chegaria ao INSERT e à UI.
    ['nome herdado de Object.prototype', { route: 'toString' }],
    ['constructor', { route: 'constructor' }],
    ['hasOwnProperty', { route: 'hasOwnProperty' }],
  ])('não emite rota quando o output é %s', async (_label, output) => {
    const { routes } = await drain([routerEnd(output)]);

    expect(routes).toEqual([]);
  });

  // O rastro das tools sai daqui, e não dos chunks do adapter: foi ler os
  // chunks que fez os carimbos pararem de ser persistidos em silêncio.
  it('repassa os três eventos de tool ao coletor', async () => {
    const { tools } = await drain([
      { event: 'on_tool_start', name: 'consultarVendas', run_id: 'run-1' },
      { event: 'on_tool_end', run_id: 'run-1' },
      { event: 'on_tool_error', run_id: 'run-2' },
    ]);

    expect(tools.map((t) => t.event)).toEqual([
      'on_tool_start',
      'on_tool_end',
      'on_tool_error',
    ]);
  });

  it('não manda ao coletor evento que não é de tool', async () => {
    const { tools } = await drain([
      { event: 'on_chat_model_stream', name: 'modelo' },
      { event: 'on_chain_start', name: 'finance' },
      routerEnd({ route: AgentRoute.FINANCE }),
    ]);

    expect(tools).toEqual([]);
  });

  it('não emite nada quando o router nunca termina', async () => {
    const { routes } = await drain([
      { event: 'on_chain_start', name: 'router' },
    ]);

    expect(routes).toEqual([]);
  });
});
