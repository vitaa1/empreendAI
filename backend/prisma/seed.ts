import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const email = 'demo@empreendai.com';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log('Usuário demo já existe, pulando seed.');
    return;
  }

  const hashedPassword = await bcrypt.hash('demo123456', 10);

  await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      name: 'Usuário Demo',
      business: {
        create: { name: 'Loja da Demo' },
      },
    },
  });

  console.log(`Usuário demo criado: ${email} / demo123456`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
