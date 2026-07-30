// Script standalone (não passa pelo bootstrap do Nest, mesmo padrão de
// scripts/ingest.ts) — mede a acurácia real do roteamento contra o Gemini
// de verdade. Roda via `npm run eval:routing`, fora do CI de propósito: o
// LLM flutua entre execuções e não há chave real no ambiente de CI.
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { HumanMessage } from '@langchain/core/messages';
import { AgentRoute } from '@prisma/client';
import { GeminiLlmProvider } from '../src/agent/llm/gemini-llm.provider';
import { createRouterNode } from '../src/agent/graph/router.node';
import {
  computeAccuracy,
  type EvalResult,
} from '../src/agent/eval/compute-accuracy';
import { ROUTING_GOLDEN_SET } from './routing-golden-set';

// Espaça as chamadas — não por causa da cota diária (15 chamadas não
// chegam perto do limite), mas para não estourar rate limit por segundo
// da API em execução sequencial rápida.
const DELAY_BETWEEN_CALLS_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const router = createRouterNode(new GeminiLlmProvider(new ConfigService()));
  const results: EvalResult[] = [];
  const errors: {
    question: string;
    expectedRoute: AgentRoute;
    error: string;
  }[] = [];

  for (const goldenCase of ROUTING_GOLDEN_SET) {
    try {
      const { route } = await router({
        messages: [new HumanMessage(goldenCase.question)],
      });
      results.push({
        question: goldenCase.question,
        expectedRoute: goldenCase.expectedRoute,
        actualRoute: route,
      });
    } catch (error) {
      errors.push({
        question: goldenCase.question,
        expectedRoute: goldenCase.expectedRoute,
        error: error instanceof Error ? error.message : String(error),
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
    console.log('\n=== Erros ===');
    for (const w of wrong) {
      console.log(
        `"${w.question}" — esperado ${w.expectedRoute}, veio ${w.actualRoute}`,
      );
    }
  }
  if (errors.length > 0) {
    console.log(
      '\n=== Falhas (exceção na chamada, fora da métrica de acurácia) ===',
    );
    for (const e of errors) {
      console.log(`"${e.question}" (esperado ${e.expectedRoute}): ${e.error}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
