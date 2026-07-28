import { AgentRoute } from '@prisma/client';
import { tapRoute, type GraphEvent } from './tap-route';

async function* eventsOf(events: GraphEvent[]): AsyncIterable<GraphEvent> {
  for (const event of events) {
    yield event;
  }
}

function routerEnd(output: unknown): GraphEvent {
  return { event: 'on_chain_end', name: 'router', data: { output } };
}

async function drain(
  events: GraphEvent[],
): Promise<{ seen: GraphEvent[]; routes: AgentRoute[] }> {
  const routes: AgentRoute[] = [];
  const seen: GraphEvent[] = [];
  for await (const event of tapRoute(eventsOf(events), (r) => routes.push(r))) {
    seen.push(event);
  }
  return { seen, routes };
}

describe('tapRoute', () => {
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

  it('não emite nada quando o router nunca termina', async () => {
    const { routes } = await drain([
      { event: 'on_chain_start', name: 'router' },
    ]);

    expect(routes).toEqual([]);
  });
});
