import { z } from 'zod';

// Regex em vez de checar só o formato: garante mês real (01-12), evitando que
// "07-2026" (invertido) ou "2026-13" passem despercebidos e gerem um período
// UTC incoerente em getMonthRangeUTC (ver indicators.service.ts).
export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar no formato YYYY-MM')
  .describe('Mês no formato YYYY-MM');
