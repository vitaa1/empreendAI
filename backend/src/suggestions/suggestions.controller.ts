import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { SuggestionDto } from './dto/suggestion.dto';
import { SuggestionsService } from './suggestions.service';

@UseGuards(JwtAuthGuard)
@Controller('suggestions')
export class SuggestionsController {
  constructor(private readonly suggestionsService: SuggestionsService) {}

  @Get()
  findAll(@CurrentUser() user: JwtPayload): Promise<SuggestionDto[]> {
    return this.suggestionsService.getSuggestions(user.businessId);
  }
}
