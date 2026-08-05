// O mês é o eixo de todo indicador financeiro, e chega por dois caminhos
// diferentes: query string (`?month=`) e path param (`/goals/:month`). A regex
// vive aqui para que os dois nunca divirjam sobre o que é um mês válido —
// aceitar `2026-13` em um e recusar no outro seria um bug invisível até
// alguém comparar os dois controllers.
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const MONTH_FORMAT_MESSAGE = 'month deve estar no formato YYYY-MM';
