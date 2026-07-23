import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { PaymentType } from '../../sales/enums/payment-type.enum';
import { SalesService } from '../../sales/sales.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

const schema = z.object({
  clienteId: z
    .string()
    .uuid()
    .optional()
    .describe('Id do cliente da venda (opcional)'),
  formaPagamento: z
    .nativeEnum(PaymentType)
    .describe('Forma de pagamento: CASH, CARD, PIX ou OTHER'),
  itens: z
    .array(
      z.object({
        produtoId: z.string().uuid().describe('Id do produto vendido'),
        quantidade: z
          .number()
          .int()
          .min(1)
          .describe('Quantidade vendida deste produto'),
      }),
    )
    .min(1)
    .describe('Itens da venda'),
});

export function createRegistrarVendaTool(salesService: SalesService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        salesService.create(businessId, {
          customerId: input.clienteId,
          paymentType: input.formaPagamento,
          items: input.itens.map((item) => ({
            productId: item.produtoId,
            quantity: item.quantidade,
          })),
        }),
      );
    },
    {
      name: 'registrarVenda',
      description:
        'Registra uma venda, dando baixa no estoque dos produtos. Use quando o usuário disser que vendeu algo. Se o estoque for insuficiente ou o produto/cliente não existir, a tool retorna um erro explicando o motivo.',
      schema,
    },
  );
}
