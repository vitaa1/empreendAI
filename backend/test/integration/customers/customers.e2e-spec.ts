import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { PaymentType } from '../../../src/sales/enums/payment-type.enum';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const OWNER_EMAIL = 'e2e-customers@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Customers';
const OTHER_EMAIL = 'e2e-customers-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Customers Outro';

describe('Customers (e2e)', () => {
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
    // Ordem importa: com Sale.customer em Restrict, apagar Cliente antes das
    // Vendas que o referenciam falharia — que é justamente a regra sob teste.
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
    await prisma.customer.deleteMany({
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
    await request(app.getHttpServer()).get('/api/v1/customers').expect(401);
  });

  it('cria, lista, busca, atualiza e remove um cliente', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Maria da Silva', contact: '11999999999' })
      .expect(201);

    const created = createResponse.body as { id: string; name: string };
    expect(created.name).toBe('Maria da Silva');

    const listResponse = await request(app.getHttpServer())
      .get('/api/v1/customers?search=maria')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const listBody = listResponse.body as { items: unknown[]; total: number };
    expect(listBody.total).toBe(1);
    expect(listBody.items).toHaveLength(1);

    const getResponse = await request(app.getHttpServer())
      .get(`/api/v1/customers/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((getResponse.body as { name: string }).name).toBe('Maria da Silva');

    const updateResponse = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ notes: 'Cliente fiel' })
      .expect(200);
    expect((updateResponse.body as { notes: string }).notes).toBe(
      'Cliente fiel',
    );

    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
  });

  it('recusa remover cliente que já tem venda registrada', async () => {
    const customerResponse = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'João Comprador' })
      .expect(201);
    const customer = customerResponse.body as { id: string };

    const productResponse = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Bolo de Cenoura', price: 25, stock: 10 })
      .expect(201);
    const product = productResponse.body as { id: string };

    const saleResponse = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId: customer.id,
        paymentType: PaymentType.PIX,
        items: [{ productId: product.id, quantity: 2 }],
      })
      .expect(201);
    const sale = saleResponse.body as { id: string };

    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${customer.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(409);

    // O cliente continua existindo...
    await request(app.getHttpServer())
      .get(`/api/v1/customers/${customer.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // ...e a venda continua apontando para ele. É esta asserção que pega a
    // regressão real: antes do Restrict, a exclusão passava e zerava o
    // customerId da venda em silêncio.
    const saleAfter = await prisma.sale.findUnique({ where: { id: sale.id } });
    expect(saleAfter?.customerId).toBe(customer.id);
  });

  it('isola clientes entre negócios diferentes', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Cliente do dono' })
      .expect(201);

    const created = createResponse.body as { id: string };

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ name: 'Tentativa' })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);
  });
});
