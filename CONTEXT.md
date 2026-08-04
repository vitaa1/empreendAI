# empreendAI

Gestão financeira e comercial de um microempreendedor brasileiro, operada por conversa em linguagem natural. Este glossário fixa a linguagem do domínio — o que cada termo significa para o dono do negócio, e com que nome ele aparece no código.

O domínio é falado em duas línguas de propósito: o microempreendedor e o LLM falam **português**; o código fala **inglês**. Cada entrada abaixo traz os dois.

> Quatro identificadores citados aqui — `OtherRevenue`, `Reversal`, `Goal` e a Despesa em regime de caixa — são **alvo, não estado atual**: a decisão está tomada (ver `docs/adr/`) e o código ainda não a reflete. Hoje existem `Revenue` (com o significado de Outra Receita), nenhuma forma de estornar uma venda e nenhuma Meta persistida.

## Language

### Quem usa

**Negócio** (`Business`):
A operação comercial de uma pessoa — é a fronteira de tudo: todo Produto, Cliente, Venda, Despesa e Conversa pertence a exatamente um Negócio, e nada atravessa essa fronteira. Uma pessoa tem um único Negócio; quem toca duas operações usa dois cadastros.
_Avoid_: empresa, conta, loja, tenant

**Usuário** (`User`):
A identidade de quem entra no sistema — credenciais e sessão. É quem faz login; o Negócio é o que ele opera. Distintos mesmo sendo sempre um para um.
_Avoid_: dono, cliente, conta

### Dinheiro entrando

**Venda** (`Sale`):
Saída de produto do estoque em troca de dinheiro. Toda venda baixa estoque — se não baixou estoque, não foi uma venda. É um lançamento histórico: uma vez registrada, nunca muda. O preço praticado fica congelado nela, e não acompanha mudanças posteriores no preço do produto.
_Avoid_: pedido, transação, receita de venda

**Estorno** (`Reversal`):
Declaração de que uma Venda registrou **mais do que de fato aconteceu** — erro de quem registrou, não desfazimento de um negócio válido. Incide sobre a quantidade de um item da Venda (podendo zerá-la), devolve o estoque correspondente e retira o valor do Faturamento **do mês da venda original**, porque aquele mês sempre esteve errado.
_Avoid_: cancelamento, devolução, edição de venda

> Devolução de mercadoria — o cliente recebeu o produto e depois o entregou de volta — **não** é Estorno e está fora do escopo deste domínio.

**Outra Receita** (`OtherRevenue`):
Dinheiro que entrou no negócio **sem** ter saído produto do estoque — prestação de serviço, consultoria, comissão.
_Avoid_: receita (solto), entrada, faturamento

**Faturamento** (`grossRevenue`):
Todo o dinheiro que entrou no período: Venda + Outra Receita. É o conceito guarda-chuva — nenhum registro isolado é um Faturamento, ele é sempre calculado sobre um período.
_Avoid_: receita bruta, renda, ganho

### O que se vende, e para quem

**Produto** (`Product`):
Item que o negócio vende, com preço e quantidade em estoque. Uma vez que tenha sido vendido, não pode mais ser apagado — a Venda depende dele para continuar significando alguma coisa.
_Avoid_: item, mercadoria, SKU

**Estoque** (`stock`):
Quantidade de um Produto disponível para venda. Nunca fica negativo: se não há quantidade suficiente, a Venda inteira falha em vez de ser registrada parcialmente.
_Avoid_: inventário, saldo, disponibilidade

**Cliente** (`Customer`):
Pessoa que compra do negócio e que o dono quer conseguir identificar depois. Uma Venda pode não ter Cliente — venda de balcão, para quem passou na rua. Cliente com Venda registrada não pode ser apagado, pela mesma razão que Produto não pode.
_Avoid_: comprador, contato, usuário

### Dinheiro saindo

**Despesa** (`Expense`):
Dinheiro que **saiu** do negócio. Só existe Despesa depois do pagamento — é o que entra no cálculo de Lucro.
_Avoid_: custo, gasto a pagar, conta

**Conta a Pagar** (`Expense` com `paid: false`):
Obrigação assumida cujo dinheiro ainda **não saiu**. Tem vencimento e não afeta Lucro nem Margem; vira Despesa no momento em que é paga.
_Avoid_: despesa pendente, despesa futura

**Lucro** (`profit`):
Faturamento menos Despesa no período — dinheiro que entrou menos dinheiro que saiu. Conta a Pagar não participa.
_Avoid_: saldo, resultado, sobra

**Meta** (`Goal`):
Faturamento que o dono do negócio quer atingir num mês. Pertence ao Negócio e vale para um mês específico — não é um número informado a cada pergunta, e o agente nunca a deduz do que foi dito antes na conversa. Meta é **sempre** de Faturamento, nunca de Lucro; ao falar dela, o agente diz "meta de faturamento" para não ser lido como "quanto sobrou".
_Avoid_: objetivo, target, previsão, meta de lucro

**Margem** (`profitMargin`):
Quanto do Faturamento sobrou como Lucro, em percentual. Indefinida quando não houve Faturamento no período (reportada como zero, não como erro).
_Avoid_: markup, margem de contribuição

### O que o agente projeta

**Cenário** (`Scenario`):
Projeção de "e se" sobre um mês já ocorrido, aplicada ao **negócio inteiro** — nunca a um produto isolado. Não altera nada: nenhum Cenário vira Venda, Despesa ou Meta.
_Avoid_: previsão, orçamento, projeção de produto

**Premissa** (`assumption`):
O que o Cenário assumiu para poder projetar — volume de vendas constante, Outra Receita constante, reajuste aplicado a todos os produtos. Acompanha obrigatoriamente todo resultado de Cenário: um número projetado sem a sua Premissa não pode ser mostrado ao usuário.
_Avoid_: aviso, ressalva, nota de rodapé

### Como o agente responde

**Especialista** (`AgentRoute`):
O papel que atende um turno da conversa — Financeiro, Comercial, Analista ou Geral. Cada turno é atendido por exatamente um, e qual foi fica visível para o usuário e gravado junto da resposta.
_Avoid_: agente, persona, modo

**Conhecimento** (`KnowledgeChunk`):
Material de referência sobre gestão e obrigações do microempreendedor (MEI, DAS, precificação) que o agente consulta para responder dúvidas. É a única origem admissível para esse tipo de resposta: o que não estiver no Conhecimento, o agente declara que não sabe.
_Avoid_: base, documentação, contexto

**Fonte** (`source`):
De onde veio um trecho de Conhecimento. Toda afirmação apoiada em Conhecimento carrega a sua Fonte, e nenhuma Fonte é mencionada sem ter vindo de uma consulta real.
_Avoid_: referência, link, citação
