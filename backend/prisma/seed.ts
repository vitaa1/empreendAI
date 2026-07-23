import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PaymentType } from '../src/sales/enums/payment-type.enum';

const prisma = new PrismaClient();

async function main() {
  const email = 'demo@empreendai.com';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log('Usuário demo já existe, pulando seed.');
    return;
  }

  const hashedPassword = await bcrypt.hash('demo123456', 10);

  const user = await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      name: 'Usuário Demo',
      business: {
        create: { name: 'Loja da Demo' },
      },
    },
    include: { business: true },
  });
  const businessId = user.business!.id;

  // Produto + venda no mês corrente (createdAt usa o default now()), para o
  // agente ter um número real pra responder "quanto vendi esse mês?".
  const [coxinha, refrigerante] = await Promise.all([
    prisma.product.create({
      data: { businessId, name: 'Coxinha', price: 6.5, stock: 40 },
    }),
    prisma.product.create({
      data: {
        businessId,
        name: 'Refrigerante Lata',
        price: 5,
        stock: 25,
      },
    }),
  ]);

  await prisma.$transaction([
    prisma.product.update({
      where: { id: coxinha.id },
      data: { stock: { decrement: 10 } },
    }),
    prisma.product.update({
      where: { id: refrigerante.id },
      data: { stock: { decrement: 5 } },
    }),
    prisma.sale.create({
      data: {
        businessId,
        paymentType: PaymentType.PIX,
        total: 90,
        items: {
          create: [
            { productId: coxinha.id, quantity: 10, unitPrice: coxinha.price },
            {
              productId: refrigerante.id,
              quantity: 5,
              unitPrice: refrigerante.price,
            },
          ],
        },
      },
    }),
  ]);

  console.log(`Usuário demo criado: ${email}`);
  console.log('Produtos e venda de exemplo criados (total: R$ 90,00)');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
