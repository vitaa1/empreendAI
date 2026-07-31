// ConfigService.get<number>(...) é só um cast de compilação — o valor real
// vindo do process.env sempre chega como string (ou undefined). Sem parse
// explícito, uma env presente mas vazia ("") não cai no "?? fallback" (não é
// undefined) e Number('') é 0, não NaN: o limite viraria 0 em silêncio.
export function parsePositiveInt(
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
