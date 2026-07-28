import { readFileSync } from 'fs';
import { join } from 'path';
import { AgentRoute } from '@prisma/client';

// Lidos uma única vez (module load) e cacheados em memória — não bloqueia o
// event loop por requisição. Em dev (`nest start`), os .md chegam em dist/
// via "assets" do nest-cli.json (`prompts/**/*.md`, recursivo); em produção
// (build via tsc puro + Docker), via o `cp -r` do script "build" do
// package.json. Os dois precisam continuar recursivos: com `cp *.md` o
// subdiretório agents/ ficava de fora e o backend só quebrava no Docker.
const TEMPLATE = readFileSync(join(__dirname, 'system_prompt.md'), 'utf-8');

// Adendo por especialista. A base acima continua sendo fonte única do papel,
// do tom e da regra anti-prompt-injection: replicá-la em quatro arquivos
// garantiria que eles divergissem com o tempo.
const ROUTE_TEMPLATES: Record<AgentRoute, string> = {
  [AgentRoute.FINANCE]: readRouteTemplate('finance'),
  [AgentRoute.SALES]: readRouteTemplate('sales'),
  [AgentRoute.ANALYST]: readRouteTemplate('analyst'),
  [AgentRoute.GENERAL]: readRouteTemplate('general'),
};

function readRouteTemplate(name: string): string {
  return readFileSync(join(__dirname, 'agents', `${name}.md`), 'utf-8');
}

const TIMEZONE = 'America/Sao_Paulo';

// A data muda a cada requisição, então fica fora do arquivo estático: é o
// que permite o modelo resolver "esse mês"/"mês passado" corretamente.
function buildDateContext(now: Date): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  return `# Contexto\n\nHoje é ${today} (fuso horário ${TIMEZONE}). Use essa data como referência para resolver expressões relativas como "esse mês", "mês passado" ou "hoje", convertendo para o formato exigido por cada tool (YYYY-MM ou YYYY-MM-DD).`;
}

export function buildSystemPrompt(now: Date = new Date()): string {
  return `${TEMPLATE}\n\n${buildDateContext(now)}`;
}

// Prompt de um especialista do grafo multiagente: base compartilhada +
// adendo do domínio + data.
export function buildSpecialistPrompt(
  route: AgentRoute,
  now: Date = new Date(),
): string {
  return `${TEMPLATE}\n\n# Sua especialidade\n\n${ROUTE_TEMPLATES[route]}\n\n${buildDateContext(now)}`;
}
