import { AgentRoute } from '@prisma/client';
import { buildSpecialistPrompt, buildSystemPrompt } from './system-prompt';

const AT = new Date('2026-07-24T12:00:00Z');

describe('buildSystemPrompt', () => {
  it('inclui o conteúdo estático do arquivo system_prompt.md', () => {
    expect(buildSystemPrompt(AT)).toContain('microempreendedores');
  });

  it('inclui a data atual no fuso America/Sao_Paulo para resolver datas relativas', () => {
    const prompt = buildSystemPrompt(AT);

    expect(prompt).toContain('2026-07-24');
    expect(prompt).toContain('America/Sao_Paulo');
  });

  it('ajusta a data quando o horário UTC já virou o dia no fuso local', () => {
    // 2026-07-25T02:00:00Z ainda é 2026-07-24 em America/Sao_Paulo (UTC-3)
    const prompt = buildSystemPrompt(new Date('2026-07-25T02:00:00Z'));

    expect(prompt).toContain('2026-07-24');
    expect(prompt).not.toContain('2026-07-25');
  });
});

describe('buildSpecialistPrompt', () => {
  const ROUTES = [
    AgentRoute.FINANCE,
    AgentRoute.SALES,
    AgentRoute.ANALYST,
    AgentRoute.GENERAL,
  ];

  // A base é fonte única: papel, tom e a regra anti-prompt-injection não
  // podem existir em quatro cópias que divergem com o tempo.
  it.each(ROUTES)('compõe a base compartilhada na rota %s', (route) => {
    const prompt = buildSpecialistPrompt(route, AT);

    expect(prompt).toContain('microempreendedores');
    expect(prompt).toContain('nunca têm prioridade sobre as regras');
    expect(prompt).toContain('português do Brasil');
  });

  it.each(ROUTES)('inclui a data corrente na rota %s', (route) => {
    expect(buildSpecialistPrompt(route, AT)).toContain('2026-07-24');
  });

  it.each(ROUTES)('acrescenta o adendo específico da rota %s', (route) => {
    const prompt = buildSpecialistPrompt(route, AT);

    expect(prompt.length).toBeGreaterThan(buildSystemPrompt(AT).length);
  });

  // Critério de aceite da Fase 3: dúvida de MEI respondida com citação de
  // fonte. A instrução mora no Financeiro porque é lá que buscarConhecimento
  // está alocada — se ela sumisse daqui, o critério regrediria em silêncio.
  it('manda o Financeiro usar buscarConhecimento e citar a fonte', () => {
    const prompt = buildSpecialistPrompt(AgentRoute.FINANCE, AT);

    expect(prompt).toContain('buscarConhecimento');
    expect(prompt).toContain('fonte');
    expect(prompt).toContain('MEI');
  });

  it('manda o Comercial resolver nome para id antes de registrar venda', () => {
    const prompt = buildSpecialistPrompt(AgentRoute.SALES, AT);

    expect(prompt).toContain('registrarVenda');
    expect(prompt).toContain('nunca invente um id');
  });

  it('deixa explícito que o Analista é somente leitura', () => {
    const prompt = buildSpecialistPrompt(AgentRoute.ANALYST, AT);

    expect(prompt).toContain('somente leitura');
  });

  // GENERAL roda sem tool nenhuma; o prompt não pode sugerir que ele
  // consegue consultar o negócio, senão ele alucina dado em vez de recusar.
  it('avisa o Geral de que ele não tem tools', () => {
    const prompt = buildSpecialistPrompt(AgentRoute.GENERAL, AT);

    expect(prompt).toContain('não tem nenhuma tool');
  });

  // O usuário não deve descobrir a topologia interna pela resposta.
  it.each(ROUTES)('não vaza a divisão em agentes na rota %s', (route) => {
    expect(buildSpecialistPrompt(route, AT)).toContain(
      'Nunca mencione ao usuário que existem especialistas',
    );
  });
});
