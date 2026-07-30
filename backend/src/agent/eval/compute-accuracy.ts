import { AgentRoute } from '@prisma/client';

export interface EvalResult {
  question: string;
  expectedRoute: AgentRoute;
  actualRoute: AgentRoute;
}

interface AccuracyBucket {
  correct: number;
  total: number;
  accuracy: number;
}

export interface AccuracyReport {
  overall: AccuracyBucket;
  byRoute: Partial<Record<AgentRoute, AccuracyBucket>>;
}

function bucket(correct: number, total: number): AccuracyBucket {
  return { correct, total, accuracy: total > 0 ? correct / total : 0 };
}

// Agrega por rota ESPERADA (não pela que o router devolveu) — é a acurácia
// de cada especialista em atrair as perguntas que deveriam ser dele, não
// uma contagem de "quantas vezes o router disse X".
export function computeAccuracy(results: EvalResult[]): AccuracyReport {
  const byRoute: Partial<
    Record<AgentRoute, { correct: number; total: number }>
  > = {};

  let correctTotal = 0;
  for (const result of results) {
    const isCorrect = result.actualRoute === result.expectedRoute;
    if (isCorrect) correctTotal++;

    const current = byRoute[result.expectedRoute] ?? { correct: 0, total: 0 };
    current.total++;
    if (isCorrect) current.correct++;
    byRoute[result.expectedRoute] = current;
  }

  return {
    overall: bucket(correctTotal, results.length),
    byRoute: Object.fromEntries(
      Object.entries(byRoute).map(([route, { correct, total }]) => [
        route,
        bucket(correct, total),
      ]),
    ),
  };
}
