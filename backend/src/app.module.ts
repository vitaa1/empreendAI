import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductsModule } from './products/products.module';
import { CustomersModule } from './customers/customers.module';
import { SalesModule } from './sales/sales.module';
import { FinanceModule } from './finance/finance.module';
import { AgentModule } from './agent/agent.module';
import { SuggestionsModule } from './suggestions/suggestions.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    ProductsModule,
    CustomersModule,
    SalesModule,
    FinanceModule,
    AgentModule,
    SuggestionsModule,
  ],
  controllers: [AppController],
  // APP_FILTER (não app.useGlobalFilters() no main.ts): assim ele também
  // vale nos e2e, que sobem o AppModule direto via
  // test/integration/support/app-factory.ts sem passar pelo main.ts.
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
