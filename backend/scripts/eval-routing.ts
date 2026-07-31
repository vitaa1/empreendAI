// Script standalone (não passa pelo bootstrap do Nest, mesmo padrão de
// scripts/ingest.ts) — mede a acurácia real do roteamento contra o Gemini
// de verdade. Roda via `npm run eval:routing`, fora do CI de propósito: o
// LLM flutua entre execuções e não há chave real no ambiente de CI.
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { HumanMessage } from '@langchain/core/messages';
import { AgentRoute } from '@prisma/client';
import { GeminiLlmProvider } from '../src/agent/llm/gemini-llm.provider';
import { createRouteDecider } from '../src/agent/graph/router.node';
import {
  computeAccuracy,
  type EvalResult,
} from '../src/agent/eval/compute-accuracy';
import { ROUTING_GOLDEN_SET } from './routing-golden-set';

// Espaça as chamadas para respeitar o limite real observado do tier
// gratuito: 5 requisições/minuto por modelo
// (GenerateRequestsPerMinutePerProjectPerModel-FreeTier), não uma cota
// diária como se assumia antes. 1s de intervalo estourava o limite na 6ª
// chamada e derrubava o resto do golden set em fallback (medido em
// 31/07/2026). 15s mantém a taxa efetiva abaixo de 5/min com folga.
const DELAY_BETWEEN_CALLS_MS = 15000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  // createRouteDecider, não createRouterNode: o nó do grafo engole
  // qualquer erro (cota estourada, API fora do ar, rota inválida) e
  // devolve ANALYST sem distinguir isso no retorno — só no log. Foi
  // exatamente essa lacuna que corrompeu silenciosamente uma medição real
  // deste golden set em 30/07/2026 (cota estourou no meio da execução, e
  // as respostas seguintes viraram ANALYST-por-fallback misturadas sem
  // aviso às respostas genuínas). createRouteDecider expõe `fallback`
  // para este script poder separar os dois casos de verdade.
  const decide = createRouteDecider(new GeminiLlmProvider(new ConfigService()));
  const results: EvalResult[] = [];
  const degraded: { question: string; expectedRoute: AgentRoute }[] = [];

  for (const goldenCase of ROUTING_GOLDEN_SET) {
    const { route, fallback } = await decide([
      new HumanMessage(goldenCase.question),
    ]);
    if (fallback) {
      // Não conta como decisão do modelo: um fallback não mede a
      // qualidade do roteamento, mede que algo (cota, rede, parse) deu
      // errado nessa chamada específica.
      degraded.push({
        question: goldenCase.question,
        expectedRoute: goldenCase.expectedRoute,
      });
    } else {
      results.push({
        question: goldenCase.question,
        expectedRoute: goldenCase.expectedRoute,
        actualRoute: route,
      });
    }
    await sleep(DELAY_BETWEEN_CALLS_MS);
  }

  const report = computeAccuracy(results);

  console.log('\n=== Acurácia por rota ===');
  for (const route of Object.values(AgentRoute)) {
    const bucket = report.byRoute[route];
    if (!bucket) continue;
    console.log(
      `${route.padEnd(8)} ${bucket.correct}/${bucket.total} (${(bucket.accuracy * 100).toFixed(0)}%)`,
    );
  }
  console.log(
    `\nGeral: ${report.overall.correct}/${report.overall.total} (${(report.overall.accuracy * 100).toFixed(0)}%)`,
  );

  const wrong = results.filter((r) => r.actualRoute !== r.expectedRoute);
  if (wrong.length > 0) {
    console.log('\n=== Erros (roteou errado) ===');
    for (const w of wrong) {
      console.log(
        `"${w.question}" — esperado ${w.expectedRoute}, veio ${w.actualRoute}`,
      );
    }
  }

  if (degraded.length > 0) {
    console.log(
      `\n=== ATENÇÃO: ${degraded.length}/${ROUTING_GOLDEN_SET.length} caso(s) caíram em fallback (cota/erro na chamada) — NÃO contam na acurácia acima ===`,
    );
    for (const d of degraded) {
      console.log(`"${d.question}" (esperado ${d.expectedRoute})`);
    }
    console.log(
      'A acurácia acima é só sobre as chamadas que o modelo respondeu de verdade. Rode de novo com a cota cheia para um resultado completo.',
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
