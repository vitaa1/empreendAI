---
status: accepted — ainda não implementado
---

# Despesa entra no resultado em regime de caixa

> **Decisão registrada, comportamento ainda não construído.** Hoje os indicadores somam todas as despesas do período, pagas ou não. Este documento descreve o que foi decidido, não o que o código faz.

Os indicadores financeiros (Lucro, Margem) contam **apenas despesas pagas**, no mês em que foram registradas. Uma obrigação assumida e ainda não paga é uma Conta a Pagar: aparece com vencimento, mas não derruba o Lucro.

Escolhemos caixa em vez de competência porque o usuário é um microempreendedor que pensa em "quanto sobrou no bolso" — não em resultado econômico do período. Um número que inclui contas ainda não pagas não corresponde a dinheiro nenhum que ele possa contar, e ele não tem como conciliar a diferença.

## Considered Options

- **Competência** (toda despesa conta, paga ou não): contabilmente mais defensável, mas exigiria atribuir o período por `dueDate`, e afasta o número do mental model do usuário.
- **Caixa estrito, com campo `paidAt`**: a despesa entraria no mês do pagamento, não no do registro. Mais correto; adiado por custar migration e um campo que só se paga quando houver registro retroativo de despesa.

## Consequences

Sem `paidAt`, `createdAt` é o proxy da data de pagamento. Isso é fiel enquanto o registro acontece junto com o gasto — o fluxo dominante, já que o usuário fala com o agente no momento em que gasta. Uma despesa antiga marcada como paga hoje cairá no mês de hoje. Se o registro retroativo virar comum, esta decisão deve ser revisitada em favor de `paidAt`.
