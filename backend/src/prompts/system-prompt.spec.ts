import { buildSystemPrompt } from './system-prompt';

describe('buildSystemPrompt', () => {
  it('inclui o conteúdo estático do arquivo system_prompt.md', () => {
    const prompt = buildSystemPrompt(new Date('2026-07-24T12:00:00Z'));

    expect(prompt).toContain('microempreendedores');
  });

  it('instrui o agente a usar buscarConhecimento e citar a fonte', () => {
    const prompt = buildSystemPrompt(new Date('2026-07-24T12:00:00Z'));

    expect(prompt).toContain('buscarConhecimento');
    expect(prompt).toContain('cite a fonte');
  });

  it('inclui a data atual no fuso America/Sao_Paulo para resolver datas relativas', () => {
    const prompt = buildSystemPrompt(new Date('2026-07-24T12:00:00Z'));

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
