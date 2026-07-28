import { SuggestionType } from '../enums/suggestion-type.enum';

export interface SuggestionDto {
  type: SuggestionType;
  title: string;
  description: string;
  // Texto enviado ao agente quando o usuário clica no card. Vive aqui (e
  // não no React) para o frontend não precisar montar frase nenhuma — a
  // regra de negócio, inclusive a pergunta que faz sentido fazer, é do
  // Service.
  prompt: string;
}
