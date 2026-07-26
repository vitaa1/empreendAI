import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

// ProductsService é exportado para o AgentModule (tool consultarProdutos).
// Quem injetar este Service precisa sempre derivar o businessId de uma
// fonte autenticada (JWT via @CurrentUser(), ou config.configurable do
// agente) — o Service confia no que recebe e filtra por ele, nunca valida
// a origem sozinho.
@Module({
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
