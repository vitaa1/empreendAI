import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { SimulationService } from './simulation.service';

// Sem controller de propósito: nada no frontend consome simulação por REST,
// só a tool do agente (AgentModule). Endpoint especulativo é o que o
// CLAUDE.md manda evitar. Testável mesmo assim via app.get(SimulationService),
// como o e2e de RAG já faz.
@Module({
  imports: [FinanceModule],
  providers: [SimulationService],
  exports: [SimulationService],
})
export class SimulationModule {}
