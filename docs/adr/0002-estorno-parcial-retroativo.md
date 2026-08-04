---
status: accepted — ainda não implementado
---

# Estorno é parcial e retroage ao mês da venda original

> **Decisão registrada, comportamento ainda não construído.** Não existe Estorno no código: `SalesService` só tem `create`, `findAll` e `findOne`, e uma venda registrada hoje não tem correção possível. Este documento descreve o que foi decidido, não o que o código faz.

Venda é lançamento imutável. A única correção possível é o **Estorno**: uma declaração de que a venda registrou mais do que aconteceu, incidindo sobre a quantidade de um item, devolvendo o estoque e retirando o valor do Faturamento **do mês da venda original** — não do mês em que o erro foi percebido.

Estorno cobre exclusivamente **erro de registro**. Devolução de mercadoria — a venda aconteceu e depois foi desfeita — é outro evento, com outra semântica de período, e está fora do escopo deste domínio.

## Considered Options

- **Estorno total** (anula a venda inteira): mais simples de validar, mas impossibilita corrigir um erro de mês passado. A venda de reposição cairia no mês corrente, porque não há registro retroativo de venda — deixando os **dois** meses errados, quando o objetivo era consertar um.
- **Lançar no mês corrente** (como faz a contabilidade, que não reabre período fechado): mantém meses fechados imutáveis, mas obriga o usuário a conviver com um mês que ele sabe estar errado. Ele não fecha períodos; ele quer que "quanto vendi em julho" seja verdade.
- **Tornar a Venda editável**: apaga histórico e empurra o projeto na direção de um ERP, contra a filosofia declarada.

## Consequences

Retroatividade significa que uma mesma pergunta sobre um mês passado pode legitimamente mudar de resposta — inclusive derrubando uma Meta que já constava como batida. É o comportamento pretendido: o mês sempre esteve errado, e a resposta anterior é que estava incorreta.

A partir da existência do Estorno, `Sale.total` deixa de ser a verdade isolada de uma venda. Todo caminho de leitura que soma vendas precisa descontar estornos — este custo é idêntico em qualquer granularidade de estorno, e portanto não pesou na escolha entre parcial e total.
