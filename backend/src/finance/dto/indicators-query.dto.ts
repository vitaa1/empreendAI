import { Matches } from 'class-validator';
import { MONTH_FORMAT_MESSAGE, MONTH_PATTERN } from './month.pattern';

export class IndicatorsQueryDto {
  @Matches(MONTH_PATTERN, { message: MONTH_FORMAT_MESSAGE })
  month: string;
}
