import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module';
import { FinanceModule } from '../finance/finance.module';
import { SuggestionsController } from './suggestions.controller';
import { SuggestionsService } from './suggestions.service';

// Só compõe Services de outros módulos — não tem repositório nem acesso
// direto ao Prisma.
@Module({
  imports: [ProductsModule, FinanceModule],
  controllers: [SuggestionsController],
  providers: [SuggestionsService],
})
export class SuggestionsModule {}
