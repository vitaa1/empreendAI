import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../../src/app.module';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { PaymentType } from '../../../src/sales/enums/payment-type.enum';

const OWNER_EMAIL = 'e2e-finance@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Finance';
const OTHER_EMAIL = 'e2e-finance-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Finance Outro';

describe('Finance (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let otherToken: string;

  const registerAndLogin = async (email: string, businessName: string) => {
    await request(app.getHttpServer()).post('/api/v1/auth/register').send({
      email,
      password: 'senha12345',
      name: 'Usuário E2E',
      businessName,
    });

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'senha12345' });

    return (loginResponse.body as { accessToken: string }).accessToken;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api/v1', { exclude: ['/'] });
    await app.init();

    prisma = app.get(PrismaService);

    ownerToken = await registerAndLogin(OWNER_EMAIL, OWNER_BUSINESS);
    otherToken = await registerAndLogin(OTHER_EMAIL, OTHER_BUSINESS);
  });

  afterAll(async () => {
    await prisma.saleItem.deleteMany({
      where: {
        sale: {
          business: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } },
        },
      },
    });
    await prisma.sale.deleteMany({
      where: { business: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } } },
    });
    await prisma.product.deleteMany({
      where: { business: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } } },
    });
    await prisma.expense.deleteMany({
      where: { business: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } } },
    });
    await prisma.revenue.deleteMany({
      where: { business: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } } },
    });
    await prisma.business.deleteMany({
      where: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [OWNER_EMAIL, OTHER_EMAIL] } },
    });
    await app.close();
  });

  it('rejeita acesso sem token', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/finance/expenses')
      .expect(401);
  });

  it('cria, lista, busca, atualiza e remove uma despesa', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Aluguel', amount: 500, category: 'Fixas' })
      .expect(201);

    const created = createResponse.body as { id: string };

    const listResponse = await request(app.getHttpServer())
      .get('/api/v1/finance/expenses?category=Fixas')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((listResponse.body as { total: number }).total).toBe(1);

    await request(app.getHttpServer())
      .get(`/api/v1/finance/expenses/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/finance/expenses/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ paid: true })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/finance/expenses/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    const updateResponse = await request(app.getHttpServer())
      .patch(`/api/v1/finance/expenses/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ paid: true })
      .expect(200);
    expect((updateResponse.body as { paid: boolean }).paid).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/v1/finance/expenses/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/finance/expenses/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
  });

  it('cria, lista, atualiza e remove uma receita, e isola entre negócios', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/finance/revenues')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Consultoria extra', amount: 300 })
      .expect(201);

    const created = createResponse.body as { id: string };

    await request(app.getHttpServer())
      .get(`/api/v1/finance/revenues/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/finance/revenues/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amount: 350 })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/finance/revenues/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });

  it('calcula os indicadores do mês somando vendas e receitas, e subtraindo despesas', async () => {
    // Os registros criados abaixo têm createdAt = now(), então o mês consultado
    // precisa ser o mês corrente (calculado em UTC, igual ao IndicatorsService).
    const month = new Date().toISOString().slice(0, 7);

    const product = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Produto indicadores', price: 100, stock: 10 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: PaymentType.CASH,
        items: [
          { productId: (product.body as { id: string }).id, quantity: 2 },
        ],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/finance/revenues')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Receita extra indicadores', amount: 50 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Despesa indicadores', amount: 70 })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const body = response.body as {
      grossRevenue: number;
      totalExpenses: number;
      profit: number;
      profitMargin: number;
    };
    expect(body.grossRevenue).toBe(250);
    expect(body.totalExpenses).toBe(70);
    expect(body.profit).toBe(180);
    expect(body.profitMargin).toBeCloseTo(72);
  });

  it('rejeita formato de mês inválido', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/finance/indicators?month=2026-13')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
  });
});
