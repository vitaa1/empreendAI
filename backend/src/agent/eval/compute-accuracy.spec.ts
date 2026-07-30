import { AgentRoute } from '@prisma/client';
import { computeAccuracy, type EvalResult } from './compute-accuracy';

function result(
  expectedRoute: AgentRoute,
  actualRoute: AgentRoute,
): EvalResult {
  return {
    question: 'irrelevante para este teste',
    expectedRoute,
    actualRoute,
  };
}

describe('computeAccuracy', () => {
  it('calcula acerto geral e por rota quando tudo acerta', () => {
    const report = computeAccuracy([
      result(AgentRoute.FINANCE, AgentRoute.FINANCE),
      result(AgentRoute.SALES, AgentRoute.SALES),
    ]);

    expect(report.overall).toEqual({ correct: 2, total: 2, accuracy: 1 });
    expect(report.byRoute[AgentRoute.FINANCE]).toEqual({
      correct: 1,
      total: 1,
      accuracy: 1,
    });
    expect(report.byRoute[AgentRoute.SALES]).toEqual({
      correct: 1,
      total: 1,
      accuracy: 1,
    });
  });

  it('agrega por rota ESPERADA, não pela rota que o roteador devolveu', () => {
    // Um caso de FINANCE que o roteador errou como GENERAL conta contra a
    // acurácia de FINANCE (é lá que a pergunta deveria ter caído), não
    // contra GENERAL.
    const report = computeAccuracy([
      result(AgentRoute.FINANCE, AgentRoute.GENERAL),
    ]);

    expect(report.byRoute[AgentRoute.FINANCE]).toEqual({
      correct: 0,
      total: 1,
      accuracy: 0,
    });
    expect(report.byRoute[AgentRoute.GENERAL]).toBeUndefined();
  });

  it('calcula acurácia parcial corretamente', () => {
    const report = computeAccuracy([
      result(AgentRoute.ANALYST, AgentRoute.ANALYST),
      result(AgentRoute.ANALYST, AgentRoute.FINANCE),
      result(AgentRoute.ANALYST, AgentRoute.ANALYST),
    ]);

    expect(report.byRoute[AgentRoute.ANALYST]).toEqual({
      correct: 2,
      total: 3,
      accuracy: 2 / 3,
    });
    expect(report.overall).toEqual({
      correct: 2,
      total: 3,
      accuracy: 2 / 3,
    });
  });

  it('devolve acurácia 0 (não NaN) para uma lista vazia', () => {
    const report = computeAccuracy([]);

    expect(report.overall).toEqual({ correct: 0, total: 0, accuracy: 0 });
    expect(report.byRoute).toEqual({});
  });
});
