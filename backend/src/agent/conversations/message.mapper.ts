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

export function extractText(message: UIMessage): string {
  return message.parts
    .filter(
      (part): part is { type: 'text'; text: string } => part.type === 'text',
    )
    .map((part) => part.text)
    .join('');
}
