import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
// `ai` é um pacote ESM-only; importado aqui só como tipo (apagado na
// compilação), então não sofre com a interop CJS/ESM em runtime.
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };

// O protocolo padrão do Vercel AI SDK (DefaultChatTransport) envia
// { id, messages, trigger } a cada turno. `id` é o identificador da
// conversa (gerado no browser); só a última mensagem (a nova, do
// usuário) é usada — o histórico é sempre recarregado do banco.
//
// `useChat` por padrão gera um id alfanumérico curto (não-UUID) se `id`
// não for passado explicitamente — o frontend (fase 2, passo 12/13)
// precisa chamar useChat({ id: crypto.randomUUID() }) para respeitar
// essa validação. Exigir UUID reduz o espaço de ids adivinháveis, já
// que uma conversa de outro negócio responde 403 (existe, mas não é
// sua) em vez de 404 — ver revisão de segurança do passo 6.
export class ChatRequestDto {
  @IsUUID('4')
  id: string;

  @IsArray()
  @ArrayMinSize(1)
  messages: UIMessage[];

  // Não usado pela lógica (sempre olhamos só a última mensagem), mas precisa
  // estar declarado para não ser rejeitado pelo ValidationPipe global
  // (whitelist: true, forbidNonWhitelisted: true em main.ts) — é isso que o
  // DefaultChatTransport real do Vercel AI SDK sempre envia.
  @IsOptional()
  @IsIn(['submit-message', 'regenerate-message'])
  trigger?: string;
}
