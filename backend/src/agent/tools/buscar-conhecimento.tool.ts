import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { RagService } from '../../rag/rag.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

const schema = z.object({
  pergunta: z
    .string()
    .min(1)
    // Cada chamada gera uma requisição de embedding paga — o limite barra
    // texto colado gigante antes de sair pra rede.
    .max(500)
    .describe('Pergunta de gestão/tributária do usuário, em texto livre'),
});

// { encontrado: false } (não uma exceção) quando a busca não acha nada
// acima do threshold — o RagService já filtra por distância cosseno
// justamente pra essa tool não "inventar" uma resposta atribuída a uma
// fonte oficial quando a pergunta é sobre outro assunto.
export function createBuscarConhecimentoTool(ragService: RagService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(async () => {
        const resultados = await ragService.search(businessId, input.pergunta);
        if (resultados.length === 0) {
          return { encontrado: false };
        }
        return { encontrado: true, resultados };
      });
    },
    {
      name: 'buscarConhecimento',
      description:
        'Busca respostas para dúvidas de gestão do negócio (MEI, impostos/DAS, limites de faturamento, fluxo de caixa, precificação) numa base de conhecimento com fonte oficial citável. Use para perguntas de conhecimento geral sobre como gerir o negócio — não para perguntas sobre os dados específicos do usuário (vendas, produtos, clientes), que têm tools próprias.',
      schema,
    },
  );
}
