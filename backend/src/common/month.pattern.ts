// O mês é o eixo de todo indicador financeiro, e chega por quatro fronteiras
// de entrada diferentes: query string (`?month=`), path param
// (`/goals/:month`), o schema Zod das tools do agente e o SimulationService,
// que valida sozinho por não ter controller. A regex vive aqui, fora de
// qualquer camada, para que as quatro nunca divirjam sobre o que é um mês
// válido — aceitar `2026-13` em uma e recusar nas outras seria um bug
// invisível até alguém comparar os arquivos.
//
// Exige mês real (01-12), e não só o formato: "07-2026" invertido ou
// "2026-13" passariam por uma checagem frouxa e gerariam um período UTC
// incoerente em getMonthRangeUTC (indicators.service.ts).
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const MONTH_FORMAT_MESSAGE = 'month deve estar no formato YYYY-MM';
