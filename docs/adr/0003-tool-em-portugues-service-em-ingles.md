---
status: accepted — vigente no código
---

# A tool fala português; o Service, inglês

O projeto exige identificadores em inglês, mas as tools do agente se chamam `registrarVenda`, `consultarIndicadores`, `buscarConhecimento`, e seus schemas usam `clienteId`, `formaPagamento`, `quantidade`. Isso é deliberado, não dívida.

Nome de tool, description e campos do schema são **superfície de prompt**: o LLM lê exatamente esses textos para decidir qual tool chamar e como preenchê-la. Mantê-los em português mantém a seleção de tool na mesma língua da conversa do usuário, que é onde o modelo tem mais ancoragem. A tool traduz para inglês ao chamar o Service — `formaPagamento → paymentType`, `quantidade → quantity` — de modo que a camada de negócio nunca vê a língua do usuário.

## Consequences

A tool é o único lugar do backend onde as duas línguas se encontram, e é onde a tradução deve ficar. Um Service que aceite `formaPagamento`, ou uma tool que se chame `recordSale`, quebram a regra em direções opostas. `CONTEXT.md` registra o par de cada termo.
