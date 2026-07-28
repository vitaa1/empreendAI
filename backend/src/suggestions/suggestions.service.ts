import { Injectable } from '@nestjs/common';
import { PaginatedResult } from '../common/pagination.interface';
import { ProductDto, ProductsService } from '../products/products.service';
import { IndicatorsService } from '../finance/indicators.service';
import { SuggestionType } from './enums/suggestion-type.enum';
import { SuggestionDto } from './dto/suggestion.dto';

// Limiar fixo em constante nomeada: uma coluna "minStock" por produto seria
// mais flexível, mas custa migration + UI de configuração — escopo de outra
// fase. Nome explícito evita número mágico solto na regra.
export const LOW_STOCK_THRESHOLD = 5;
// Quantos produtos são citados por nome na descrição; o total real vem do
// count da consulta paginada, então não é preciso trazer o catálogo inteiro.
const MAX_LISTED_PRODUCTS = 3;

function currentMonthUTC(): string {
  const now = new Date();
  const month = `${now.getUTCMonth() + 1}`.padStart(2, '0');
  return `${now.getUTCFullYear()}-${month}`;
}

@Injectable()
export class SuggestionsService {
  constructor(
    private readonly productsService: ProductsService,
    private readonly indicatorsService: IndicatorsService,
  ) {}

  // Compõe Services existentes — nenhuma query própria. As duas consultas
  // são independentes, então vão em paralelo; ambas já filtram por
  // businessId com índice.
  async getSuggestions(businessId: string): Promise<SuggestionDto[]> {
    const [lowStock, indicators] = await Promise.all([
      this.productsService.findAll(businessId, {
        stockBelow: LOW_STOCK_THRESHOLD,
        limit: MAX_LISTED_PRODUCTS,
      }),
      this.indicatorsService.getIndicators(businessId, currentMonthUTC()),
    ]);

    const suggestions: SuggestionDto[] = [];

    if (lowStock.total > 0) {
      suggestions.push(this.buildLowStockSuggestion(lowStock));
    }

    // Estritamente negativo: mês zerado (negócio novo, sem lançamento) não
    // é prejuízo e não deve disparar alarme.
    if (indicators.profit < 0) {
      suggestions.push(this.buildNegativeProfitSuggestion(indicators.profit));
    }

    return suggestions;
  }

  // Tipo real do ProductsService.findAll (não um formato estrutural solto):
  // se o contrato mudar, o TypeScript aponta aqui.
  private buildLowStockSuggestion(
    lowStock: PaginatedResult<ProductDto>,
  ): SuggestionDto {
    const nomes = lowStock.items.map((product) => product.name).join(', ');
    const restantes = lowStock.total - lowStock.items.length;
    const description =
      restantes > 0
        ? `${lowStock.total} produtos com estoque baixo, entre eles ${nomes}.`
        : `Estoque baixo em: ${nomes}.`;

    return {
      type: SuggestionType.LOW_STOCK,
      title: 'Estoque acabando',
      description,
      prompt: 'Quais produtos estão com estoque baixo?',
    };
  }

  private buildNegativeProfitSuggestion(profit: number): SuggestionDto {
    const prejuizo = Math.abs(profit).toFixed(2).replace('.', ',');
    return {
      type: SuggestionType.NEGATIVE_PROFIT,
      title: 'Mês no vermelho',
      description: `Suas despesas superaram o faturamento em R$ ${prejuizo} neste mês.`,
      prompt: 'Como estão meus indicadores deste mês?',
    };
  }
}
