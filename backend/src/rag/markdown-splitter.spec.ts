import { extractTitle, splitMarkdown } from './markdown-splitter';

describe('extractTitle', () => {
  it('extrai o título de nível 1 do documento', () => {
    expect(extractTitle('# Título do Documento\n\nTexto.')).toBe(
      'Título do Documento',
    );
  });

  it('lança erro quando não há título de nível 1', () => {
    expect(() => extractTitle('## Só uma seção\n\nConteúdo.')).toThrow(
      'Documento sem título de nível 1 (#)',
    );
  });
});

describe('splitMarkdown', () => {
  it('gera um chunk por seção quando cada seção é curta', () => {
    const markdown = [
      '# Documento de Teste',
      '',
      '## Primeira seção',
      '',
      'Conteúdo da primeira seção.',
      '',
      '## Segunda seção',
      '',
      'Conteúdo da segunda seção.',
    ].join('\n');

    const chunks = splitMarkdown(markdown);

    expect(chunks).toHaveLength(2);
    expect(chunks[0].chunk).toBe(
      '# Documento de Teste\n## Primeira seção\n\nConteúdo da primeira seção.',
    );
    expect(chunks[1].chunk).toBe(
      '# Documento de Teste\n## Segunda seção\n\nConteúdo da segunda seção.',
    );
  });

  it('prefixa cada chunk com o título do documento e da seção', () => {
    const markdown = '# Doc\n\n## Seção Única\n\nTexto qualquer.';

    const [chunk] = splitMarkdown(markdown);

    expect(chunk.chunk.startsWith('# Doc\n## Seção Única\n\n')).toBe(true);
  });

  it('divide uma seção longa em múltiplos chunks por parágrafo, sem cortar parágrafo no meio', () => {
    const paragrafoGrande = 'Frase de teste repetida. '.repeat(80); // ~2000 chars
    const markdown = [
      '# Doc Grande',
      '',
      '## Seção Longa',
      '',
      paragrafoGrande,
      '',
      paragrafoGrande,
      '',
      'Parágrafo curto final.',
    ].join('\n');

    const chunks = splitMarkdown(markdown);

    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c) => {
      expect(c.chunk.startsWith('# Doc Grande\n## Seção Longa\n\n')).toBe(true);
    });
    // nenhum parágrafo foi cortado no meio: o texto de cada parágrafo
    // original aparece inteiro em algum chunk
    expect(chunks.some((c) => c.chunk.includes(paragrafoGrande.trim()))).toBe(
      true,
    );
    expect(chunks.some((c) => c.chunk.includes('Parágrafo curto final.'))).toBe(
      true,
    );
  });

  it('trata conteúdo antes do primeiro ## como uma seção de introdução', () => {
    const markdown = [
      '# Doc',
      '',
      'Texto solto antes de qualquer seção.',
      '',
      '## Seção',
      '',
      'Conteúdo da seção.',
    ].join('\n');

    const chunks = splitMarkdown(markdown);

    expect(chunks).toHaveLength(2);
    expect(chunks[0].chunk).toBe(
      '# Doc\n## Introdução\n\nTexto solto antes de qualquer seção.',
    );
  });

  it('lança erro quando o markdown não tem um título de nível 1 (#)', () => {
    const markdown = '## Só uma seção, sem H1\n\nConteúdo.';

    expect(() => splitMarkdown(markdown)).toThrow(
      'Documento sem título de nível 1 (#)',
    );
  });

  it('devolve lista vazia quando o documento só tem título, sem nenhuma seção com conteúdo', () => {
    // Comportamento documentado: o script de ingestão (scripts/ingest.ts)
    // trata 0 chunks como erro de corpus e lança — este teste só fixa o
    // que splitMarkdown devolve nesse caso, não o que o ingest faz com isso.
    expect(splitMarkdown('# Só o título\n\n')).toEqual([]);
  });

  it('não corta um único parágrafo maior que o limite da seção (vira um chunk sozinho, acima do limite)', () => {
    const paragrafoUnicoGigante = 'Frase de teste repetida. '.repeat(120); // ~3000 chars, sem quebra de parágrafo
    const markdown = `# Doc\n\n## Seção\n\n${paragrafoUnicoGigante}`;

    const chunks = splitMarkdown(markdown);

    expect(chunks).toHaveLength(1);
    expect(chunks[0].chunk).toContain(paragrafoUnicoGigante.trim());
  });
});
