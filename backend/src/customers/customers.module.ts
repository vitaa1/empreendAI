import { Module } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

// CustomersService é exportado para o AgentModule (tool consultarClientes).
// Quem injetar este Service precisa sempre derivar o businessId de uma
// fonte autenticada (JWT via @CurrentUser(), ou config.configurable do
// agente) — o Service confia no que recebe e filtra por ele, nunca valida
// a origem sozinho.
@Module({
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
