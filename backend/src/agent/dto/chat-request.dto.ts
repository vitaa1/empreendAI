import { ArrayMinSize, IsArray, IsNotEmpty, IsString } from 'class-validator';
// `ai` é um pacote ESM-only; importado aqui só como tipo (apagado na
// compilação), então não sofre com a interop CJS/ESM em runtime.
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };

// O protocolo padrão do Vercel AI SDK (DefaultChatTransport) envia
// { id, messages, trigger } a cada turno. `id` é o identificador da
// conversa (gerado no browser); só a última mensagem (a nova, do
// usuário) é usada — o histórico é sempre recarregado do banco.
export class ChatRequestDto {
  @IsString()
  @IsNotEmpty()
  id: string;

  @IsArray()
  @ArrayMinSize(1)
  messages: UIMessage[];
}
