import {
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';
import { MAX_REASON_LENGTH } from '../sales.service';

export class CreateReversalDto {
  // Inteiro positivo: estorna-se unidade vendida, e a guarda atômica do
  // Service compara com `quantity` do item, que também é inteiro.
  @IsInt()
  @IsPositive()
  quantity: number;

  // Opcional de propósito (ADR 0002): exigir justificativa travaria a
  // correção de quem só quer consertar o número.
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REASON_LENGTH)
  reason?: string;
}
