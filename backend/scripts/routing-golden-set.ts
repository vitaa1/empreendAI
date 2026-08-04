// 17 pares pergunta→rota, derivados do critério de router_prompt.md — com
// frases diferentes das usadas como exemplo no próprio prompt (senão o
// teste só mediria memorização, não generalização). Inclui os casos-
// armadilha documentados como invariantes da Fase 3/4: MEI/DAS cai em
// FINANCE (não GENERAL, é lá que buscarConhecimento vive) e simulação de
// preço/despesa cai em ANALYST (não FINANCE, mesmo falando de lucro).
// Definir meta e corrigir venda errada entraram na Fase 5 com definirMeta e
// estornarVenda — sem elas aqui, o golden set mediria uma superfície antiga.
import { AgentRoute } from '@prisma/client';

export interface GoldenCase {
  question: string;
  expectedRoute: AgentRoute;
}

export const ROUTING_GOLDEN_SET: GoldenCase[] = [
  // FINANCE
  {
    question: 'quanto eu já lucrei esse mês?',
    expectedRoute: AgentRoute.FINANCE,
  },
  {
    question: 'posso descontar o aluguel do imposto do MEI?',
    expectedRoute: AgentRoute.FINANCE,
  },
  {
    question: 'qual o teto de faturamento pra continuar MEI?',
    expectedRoute: AgentRoute.FINANCE,
  },
  {
    question: 'preciso cobrar quanto pra não ter prejuízo nessa coxinha?',
    expectedRoute: AgentRoute.FINANCE,
  },
  {
    question: 'quero faturar 5 mil esse mês',
    expectedRoute: AgentRoute.FINANCE,
  },
  // SALES
  {
    question: 'acabei de vender 3 brigadeiros fiado',
    expectedRoute: AgentRoute.SALES,
  },
  {
    question: 'tem algum produto quase no fim do estoque?',
    expectedRoute: AgentRoute.SALES,
  },
  {
    question: 'o que tem no endereço do CEP 04538-132?',
    expectedRoute: AgentRoute.SALES,
  },
  {
    question: 'quem são meus clientes cadastrados?',
    expectedRoute: AgentRoute.SALES,
  },
  {
    question: 'lancei aquela venda duas vezes sem querer, dá pra desfazer uma?',
    expectedRoute: AgentRoute.SALES,
  },
  // ANALYST
  {
    question: 'por que esse mês vendi menos que o passado?',
    expectedRoute: AgentRoute.ANALYST,
  },
  {
    question: 'se eu baixar o preço em 15%, o que acontece com o lucro?',
    expectedRoute: AgentRoute.ANALYST,
  },
  {
    question: 'minhas vendas estão em alta ou em baixa?',
    expectedRoute: AgentRoute.ANALYST,
  },
  {
    question: 'compara meu lucro de julho com o de junho',
    expectedRoute: AgentRoute.ANALYST,
  },
  // GENERAL
  { question: 'oi, bom dia!', expectedRoute: AgentRoute.GENERAL },
  {
    question: 'qual é a maior montanha do mundo?',
    expectedRoute: AgentRoute.GENERAL,
  },
  { question: 'me conta uma piada', expectedRoute: AgentRoute.GENERAL },
];
