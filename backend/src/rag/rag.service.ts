import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  EMBEDDINGS_PROVIDER,
  type EmbeddingsProvider,
} from './embeddings/embeddings-provider.interface';

export interface KnowledgeResultDto {
  trecho: string;
  titulo: string;
  fonte: string;
}

const MAX_RESULTS = 4;
// Calibrado empiricamente contra o corpus real (ver commit do script de
// ingestão): perguntas dentro do domínio ficaram com distância cosseno
// <= 0.30; a mais próxima fora do domínio observada ficou em 0.40
// ("receita de bolo" — "receita" também significa faturamento nos
// documentos). 0.35 fica no meio do gap, com margem pros dois lados.
const DISTANCE_THRESHOLD = 0.35;

interface KnowledgeChunkRow {
  chunk: string;
  title: string;
  source: string;
  dist: number;
}

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMBEDDINGS_PROVIDER)
    private readonly embeddings: EmbeddingsProvider,
  ) {}

  // businessId não filtra a busca — a base de conhecimento é global por
  // design (ver comentário no model KnowledgeChunk). Mantido como 1º
  // parâmetro só por convenção do projeto e para atribuição em log.
  async search(
    businessId: string,
    pergunta: string,
  ): Promise<KnowledgeResultDto[]> {
    const queryEmbedding = await this.embeddings.embedQuery(pergunta);
    // number[] cru vira array do Postgres, não vector — precisa ir como
    // string e ser castado.
    const literal = JSON.stringify(queryEmbedding);

    const rows = await this.prisma.$queryRaw<KnowledgeChunkRow[]>`
      SELECT chunk, title, source, dist FROM (
        SELECT "chunk", "title", "source", (embedding <=> ${literal}::vector) AS dist
        FROM "KnowledgeChunk"
      ) sub
      WHERE dist < ${DISTANCE_THRESHOLD}
      ORDER BY dist ASC
      LIMIT ${MAX_RESULTS}
    `;

    // Nunca logar "pergunta" em texto pleno — o usuário pode colar dado
    // financeiro/pessoal do próprio negócio no campo de busca, e isso
    // acumularia em log estruturado de longo prazo.
    this.logger.log(
      `businessId=${businessId} tamanhoPergunta=${pergunta.length} resultados=${rows.length}`,
    );

    return rows.map((row) => ({
      trecho: row.chunk,
      titulo: row.title,
      fonte: row.source,
    }));
  }
}
