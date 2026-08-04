import { IsNumber, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class CreateOtherRevenueDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  description: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount: number;
}
