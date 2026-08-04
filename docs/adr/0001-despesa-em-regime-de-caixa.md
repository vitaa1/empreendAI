---
status: accepted — vigente no código
---

# Despesa entra no resultado em regime de caixa

Os indicadores financeiros (Lucro, Margem) contam **apenas despesas pagas**, no mês em que foram registradas. Uma obrigação assumida e ainda não paga é uma Conta a Pagar: aparece com vencimento, mas não derruba o Lucro.

Escolhemos caixa em vez de competência porque o usuário é um microempreendedor que pensa em "quanto sobrou no bolso" — não em resultado econômico do período. Um número que inclui contas ainda não pagas não corresponde a dinheiro nenhum que ele possa contar, e ele não tem como conciliar a diferença.

## Considered Options

- **Competência** (toda despesa conta, paga ou não): contabilmente mais defensável, mas exigiria atribuir o período por `dueDate`, e afasta o número do mental model do usuário.
- **Caixa estrito, com campo `paidAt`**: a despesa entraria no mês do pagamento, não no do registro. Mais correto; adiado por custar migration e um campo que só se paga quando houver registro retroativo de despesa.

## Consequences

O default da coluna `Expense.paid` passou de `false` para `true`, acompanhando o do service — antes eles divergiriam, e quem inserisse por fora (seed, scripts, testes) cairia na regra oposta à do domínio.

As linhas já existentes com `paid = false` foram marcadas como pagas na migration. Elas nasceram de um default que significava "não especificado", não de alguém declarar que não pagou; sem o backfill, uma despesa registrada como "gastei 50 no gás" sairia do Lucro em silêncio e o resultado de meses já fechados mudaria sem nada ter sido pago a menos. Uma Conta a Pagar registrada deliberadamente antes desta mudança é, no banco, indistinta do default antigo, e também foi marcada como paga — aceito por ser o erro menos danoso dos dois.

Sem `paidAt`, `createdAt` é o proxy da data de pagamento. Isso é fiel enquanto o registro acontece junto com o gasto — o fluxo dominante, já que o usuário fala com o agente no momento em que gasta. Uma despesa antiga marcada como paga hoje cairá no mês de hoje. Se o registro retroativo virar comum, esta decisão deve ser revisitada em favor de `paidAt`.
