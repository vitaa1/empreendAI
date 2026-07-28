// Chunking simples de propósito: o corpus é escrito por nós mesmos em
// backend/knowledge/ (não é conteúdo de terceiros imprevisível), então não
// há necessidade de overlap (existe para não cortar frase de um documento
// que não se controla) nem de contar tokens com um tokenizer que de
// qualquer forma não seria o do Gemini (rigor falso). Split por "##" e,
// dentro de uma seção grande, por parágrafo — nunca no meio de um
// parágrafo.
const MAX_SECTION_LENGTH = 2000;
const INTRO_SECTION_TITLE = 'Introdução';

export interface MarkdownChunk {
  chunk: string;
}

interface Section {
  title: string;
  content: string;
}

function splitSections(body: string): Section[] {
  const sections: Section[] = [];
  const lines = body.split('\n');

  let currentTitle: string | null = null;
  let currentLines: string[] = [];

  const flush = () => {
    const content = currentLines.join('\n').trim();
    if (!content) return;
    sections.push({ title: currentTitle ?? INTRO_SECTION_TITLE, content });
  };

  for (const line of lines) {
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      currentTitle = heading[1].trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  flush();

  return sections;
}

function packParagraphs(content: string, maxLength: number): string[] {
  const paragraphs = content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const paragraph of paragraphs) {
    const candidate = current ? `${current}\n\n${paragraph}` : paragraph;
    if (current && candidate.length > maxLength) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  return chunks;
}

function matchTitle(markdown: string): RegExpExecArray {
  const titleMatch = /^#\s+(.+)$/m.exec(markdown);
  if (!titleMatch) {
    throw new Error('Documento sem título de nível 1 (#)');
  }
  return titleMatch;
}

// Exportado à parte (não só usado internamente por splitMarkdown) porque o
// script de ingestão precisa do título do documento uma vez por arquivo,
// para popular a coluna "title".
export function extractTitle(markdown: string): string {
  return matchTitle(markdown)[1].trim();
}

export function splitMarkdown(markdown: string): MarkdownChunk[] {
  const titleMatch = matchTitle(markdown);
  const docTitle = titleMatch[1].trim();
  const body = markdown.slice(titleMatch.index + titleMatch[0].length);

  const sections = splitSections(body);

  return sections.flatMap((section) => {
    const parts =
      section.content.length > MAX_SECTION_LENGTH
        ? packParagraphs(section.content, MAX_SECTION_LENGTH)
        : [section.content];

    return parts.map((part) => ({
      chunk: `# ${docTitle}\n## ${section.title}\n\n${part}`,
    }));
  });
}
