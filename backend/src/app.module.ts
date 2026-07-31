import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule, seconds } from '@nestjs/throttler';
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
import { parsePositiveInt } from './common/parse-positive-int';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Default generoso e global — a proteção real por endpoint (custo de
    // LLM em /agent/chat, sondagem de UUID em /agent/conversations/:id/messages,
    // brute-force em /auth/login e /auth/register) é o @Throttle mais
    // apertado no próprio controller.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: seconds(
            parsePositiveInt(config.get<string>('THROTTLE_TTL'), 60),
          ),
          limit: parsePositiveInt(config.get<string>('THROTTLE_LIMIT'), 100),
        },
      ],
    }),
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
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
