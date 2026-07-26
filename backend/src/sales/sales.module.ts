import { Module } from '@nestjs/common';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

// SalesService é exportado para o AgentModule (tool consultarVendas).
// Quem injetar este Service precisa sempre derivar o businessId de uma
// fonte autenticada (JWT via @CurrentUser(), ou config.configurable do
// agente) — o Service confia no que recebe e filtra por ele, nunca valida
// a origem sozinho.
@Module({
  controllers: [SalesController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
