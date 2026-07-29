import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FinanceModule } from '../finance/finance.module';
import { SalesModule } from '../sales/sales.module';
import { ProductsModule } from '../products/products.module';
import { CustomersModule } from '../customers/customers.module';
import { RagModule } from '../rag/rag.module';
import { SimulationModule } from '../simulation/simulation.module';
import { LLM_PROVIDER, type LLMProvider } from './llm/llm-provider.interface';
import { GeminiLlmProvider } from './llm/gemini-llm.provider';
import { SpecialistGraphFactory } from './graph/specialist-graph.factory';
import { MultiAgentGraphFactory } from './graph/multi-agent-graph.factory';
import { ToolsProvider } from './tools/tools.provider';
import { McpToolsProvider } from './tools/mcp-tools.provider';
import { ConversationsService } from './conversations/conversations.service';
import { AgentService } from './agent.service';
import { AgentController } from './agent.controller';

@Module({
  imports: [
    FinanceModule,
    SalesModule,
    ProductsModule,
    CustomersModule,
    RagModule,
    SimulationModule,
  ],
  controllers: [AgentController],
  providers: [
    GeminiLlmProvider,
    {
      provide: LLM_PROVIDER,
      useFactory: (
        configService: ConfigService,
        geminiLlmProvider: GeminiLlmProvider,
      ): LLMProvider => {
        const provider = configService.get<string>('LLM_PROVIDER') ?? 'gemini';
        if (provider !== 'gemini') {
          throw new Error(`LLM_PROVIDER "${provider}" não suportado`);
        }
        return geminiLlmProvider;
      },
      inject: [ConfigService, GeminiLlmProvider],
    },
    SpecialistGraphFactory,
    MultiAgentGraphFactory,
    McpToolsProvider,
    ToolsProvider,
    ConversationsService,
    AgentService,
  ],
})
export class AgentModule {}
