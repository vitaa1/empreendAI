import { ToolRunnableConfig } from '@langchain/core/tools';

export interface AgentConfigurable extends Record<string, unknown> {
  businessId: string;
}

// Fronteira de isolamento multi-tenant do agente: businessId nunca entra em
// `messages` (visível/manipulável pelo LLM), só chega às tools via config.configurable,
// propagado pelo ToolNode a partir do que for passado em graph.invoke/.streamEvents.
export function getBusinessId(
  config: ToolRunnableConfig<AgentConfigurable>,
): string {
  const businessId = config.configurable?.businessId;
  if (!businessId) {
    throw new Error(
      'businessId ausente no config da tool — falha de isolamento multi-tenant',
    );
  }
  return businessId;
}
