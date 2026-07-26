import { Module } from '@nestjs/common';
import { RagService } from './rag.service';
import { EMBEDDINGS_PROVIDER } from './embeddings/embeddings-provider.interface';
import { GeminiEmbeddingsProvider } from './embeddings/gemini-embeddings.provider';

// RagService é exportado para o AgentModule (tool buscarConhecimento). Sem
// factory de escolha de provider por env (como o LLM_PROVIDER do
// AgentModule) porque não há hoje mais de uma implementação real de
// EmbeddingsProvider — useClass direto evita um env var/branch sem
// alternativa de verdade para escolher.
@Module({
  providers: [
    RagService,
    { provide: EMBEDDINGS_PROVIDER, useClass: GeminiEmbeddingsProvider },
  ],
  exports: [RagService],
})
export class RagModule {}
