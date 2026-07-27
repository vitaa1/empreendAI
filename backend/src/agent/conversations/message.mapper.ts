import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages';
import { Message, MessageRole } from '@prisma/client';
// `ai` é um pacote ESM-only; importado aqui só como tipo (apagado na
// compilação), então não sofre com a interop CJS/ESM em runtime.
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };

export function toLangChainMessages(messages: Message[]): BaseMessage[] {
  return messages.map((message) =>
    message.role === MessageRole.USER
      ? new HumanMessage(message.content)
      : new AIMessage(message.content),
  );
}

// Direção inversa de toLangChainMessages: alimenta o endpoint de histórico
// que hidrata o useChat no frontend. O id persistido vira o id do UIMessage
// — é a key estável que o React precisa para a lista sobreviver a um F5.
// Só há parts de texto: o rastro de tool-calls do turno vive em
// Message.toolCalls (ainda não exposto), não em parts.
export function toUIMessages(messages: Message[]): UIMessage[] {
  return messages.map((message) => ({
    id: message.id,
    role: message.role === MessageRole.USER ? 'user' : 'assistant',
    parts: [{ type: 'text', text: message.content }],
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
