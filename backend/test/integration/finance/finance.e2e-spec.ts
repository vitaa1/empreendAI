import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { PaymentType } from '../../../src/sales/enums/payment-type.enum';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const OWNER_EMAIL = 'e2e-finance@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Finance';
const OTHER_EMAIL = 'e2e-finance-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Finance Outro';

describe('Finance (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let otherToken: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());

    ownerToken = await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
    otherToken = await registerAndLogin(app, OTHER_EMAIL, OTHER_BUSINESS);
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
    await prisma.otherRevenue.deleteMany({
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

  it('isola despesas entre negócios diferentes', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Despesa do dono', amount: 100 })
      .expect(201);
    const created = createResponse.body as { id: string };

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

    // Limpa o registro para não inflar o teste de indicadores do mês corrente, mais abaixo.
    await request(app.getHttpServer())
      .delete(`/api/v1/finance/expenses/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });

  it('cria, atualiza e remove uma receita', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/finance/other-revenues')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Consultoria extra', amount: 300 })
      .expect(201);

    const created = createResponse.body as { id: string };

    await request(app.getHttpServer())
      .patch(`/api/v1/finance/other-revenues/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amount: 350 })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/finance/other-revenues/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });

  it('isola receitas entre negócios diferentes', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/finance/other-revenues')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Receita do dono', amount: 100 })
      .expect(201);
    const created = createResponse.body as { id: string };

    await request(app.getHttpServer())
      .get(`/api/v1/finance/other-revenues/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/finance/other-revenues/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ amount: 999 })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/finance/other-revenues/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    // Limpa o registro para não inflar o teste de indicadores do mês corrente, mais abaixo.
    await request(app.getHttpServer())
      .delete(`/api/v1/finance/other-revenues/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });

  it('calcula os indicadores do mês somando vendas e receitas, e subtraindo despesas', async () => {
    // Os registros criados abaixo têm createdAt = now(), então o mês consultado
    // precisa ser o mês corrente (calculado em UTC, igual ao IndicatorsService).
    // Comparamos por delta (depois - antes) em vez de valor absoluto, para não
    // depender de nenhum outro teste deste arquivo ter deixado o tenant "zerado".
    const month = new Date().toISOString().slice(0, 7);

    const before = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const beforeBody = before.body as {
      grossRevenue: number;
      totalExpenses: number;
      profit: number;
    };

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
      .post('/api/v1/finance/other-revenues')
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
    expect(body.grossRevenue - beforeBody.grossRevenue).toBe(250);
    expect(body.totalExpenses - beforeBody.totalExpenses).toBe(70);
    expect(body.profit - beforeBody.profit).toBe(180);
    expect(body.profitMargin).toBeCloseTo(
      (body.profit / body.grossRevenue) * 100,
    );
  });

  it('ignora conta a pagar (despesa não paga) no cálculo de lucro', async () => {
    const month = new Date().toISOString().slice(0, 7);

    const before = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const beforeBody = before.body as {
      totalExpenses: number;
      profit: number;
    };

    // Conta a Pagar: dinheiro ainda não saiu do bolso, então não pode
    // derrubar o Lucro do mês. Ver docs/adr/0001-despesa-em-regime-de-caixa.
    await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        description: 'Farinha a prazo',
        amount: 200,
        paid: false,
        dueDate: '2099-01-31',
      })
      .expect(201);

    const after = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const afterBody = after.body as { totalExpenses: number; profit: number };

    expect(afterBody.totalExpenses).toBe(beforeBody.totalExpenses);
    expect(afterBody.profit).toBe(beforeBody.profit);
  });

  it('passa a contar a despesa no lucro quando ela é marcada como paga', async () => {
    const month = new Date().toISOString().slice(0, 7);

    const created = await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Gás a prazo', amount: 150, paid: false })
      .expect(201);
    const expenseId = (created.body as { id: string }).id;

    const before = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const beforeExpenses = (before.body as { totalExpenses: number })
      .totalExpenses;

    await request(app.getHttpServer())
      .patch(`/api/v1/finance/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ paid: true })
      .expect(200);

    const after = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect((after.body as { totalExpenses: number }).totalExpenses).toBe(
      beforeExpenses + 150,
    );
  });

  it('isola indicadores entre negócios diferentes', async () => {
    const month = new Date().toISOString().slice(0, 7);

    const before = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const otherRevenue = await request(app.getHttpServer())
      .post('/api/v1/finance/other-revenues')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ description: 'Receita do outro negócio', amount: 9999 })
      .expect(201);

    const after = await request(app.getHttpServer())
      .get(`/api/v1/finance/indicators?month=${month}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(after.body).toEqual(before.body);

    await request(app.getHttpServer())
      .delete(
        `/api/v1/finance/other-revenues/${(otherRevenue.body as { id: string }).id}`,
      )
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(204);
  });

  it('rejeita formato de mês inválido', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/finance/indicators?month=2026-13')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
  });
});
