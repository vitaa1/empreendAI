// Log estruturado mínimo (uma linha JSON por evento) — o workspace não tem
// framework de logging e console solto é vetado pela convenção do projeto.
export function logInfo(
  msg: string,
  fields: Record<string, unknown> = {},
): void {
  console.log(JSON.stringify({ level: 'info', msg, ...fields }));
}

export function logError(
  msg: string,
  fields: Record<string, unknown> = {},
): void {
  console.error(JSON.stringify({ level: 'error', msg, ...fields }));
}
