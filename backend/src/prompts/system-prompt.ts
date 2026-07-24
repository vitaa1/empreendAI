import { readFileSync } from 'fs';
import { join } from 'path';

// Lido uma única vez (module load) e cacheado em memória — não bloqueia o
// event loop por requisição. Em dev (`nest start`), o .md chega em dist/
// via "assets" do nest-cli.json; em produção (build via tsc puro + Docker),
// via o passo de cp manual no script "build" do package.json — os dois
// precisam ser mantidos em sincronia se este diretório ganhar mais arquivos.
const TEMPLATE = readFileSync(join(__dirname, 'system_prompt.md'), 'utf-8');

const TIMEZONE = 'America/Sao_Paulo';

export function buildSystemPrompt(now: Date = new Date()): string {
  // A data muda a cada requisição, então fica fora do arquivo estático:
  // é o que permite o modelo resolver "esse mês"/"mês passado" corretamente.
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  return `${TEMPLATE}\n\n# Contexto\n\nHoje é ${today} (fuso horário ${TIMEZONE}). Use essa data como referência para resolver expressões relativas como "esse mês", "mês passado" ou "hoje", convertendo para o formato exigido por cada tool (YYYY-MM ou YYYY-MM-DD).`;
}
