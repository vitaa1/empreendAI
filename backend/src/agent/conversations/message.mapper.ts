import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages';
import { Message, MessageRole } from '@prisma/client';
// `ai` é um pacote ESM-only; importado aqui só como tipo (apagado na
// compilação), então não sofre com a interop CJS/ESM em runtime.
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };
import type { PersistedToolCall } from './tool-call-collector';
import { buildRoutePart } from '../route-part';

export function toLangChainMessages(messages: Message[]): BaseMessage[] {
  return messages.map((message) =>
    message.role === MessageRole.USER
      ? new HumanMessage(message.content)
      : new AIMessage(message.content),
  );
}

// Os carimbos vêm antes do texto, como na conversa ao vivo: o agente chama
// as tools e só então redige a resposta.
function toToolParts(toolCalls: unknown): UIMessage['parts'] {
  // Coluna Json livre: dado antigo (anterior a esta feature) ou corrompido
  // não pode derrubar o carregamento do histórico inteiro.
  if (!Array.isArray(toolCalls)) return [];

  return (toolCalls as PersistedToolCall[])
    .filter((call) => call?.toolCallId && call?.toolName)
    .map((call) =>
      call.errorText !== undefined
        ? {
            type: 'dynamic-tool' as const,
            toolName: call.toolName,
            toolCallId: call.toolCallId,
            state: 'output-error' as const,
            input: call.input,
            errorText: call.errorText,
          }
        : {
            type: 'dynamic-tool' as const,
            toolName: call.toolName,
            toolCallId: call.toolCallId,
            state: 'output-available' as const,
            input: call.input,
            output: call.output,
          },
    );
}

// Direção inversa de toLangChainMessages: alimenta o endpoint de histórico
// que hidrata o useChat no frontend. O id persistido vira o id do UIMessage
// — é a key estável que o React precisa para a lista sobreviver a um F5.
export function toUIMessages(messages: Message[]): UIMessage[] {
  return messages.map((message) => ({
    id: message.id,
    role: message.role === MessageRole.USER ? 'user' : 'assistant',
    // Mesma ordem da conversa ao vivo: primeiro quem atendeu, depois o que
    // foi executado, e só então o texto. Mensagens anteriores à Fase 4 têm
    // route nulo e simplesmente não ganham o carimbo.
    parts: [
      ...(message.route ? [buildRoutePart(message.route)] : []),
      ...toToolParts(message.toolCalls),
      { type: 'text', text: message.content },
    ],
  }));
}

export function extractText(message: UIMessage): string {
  return message.parts
    .filter(
      (part): part is { type: 'text'; text: string } => part.type === 'text',
    )
    .map((part) => part.text)
    .join('');
}
