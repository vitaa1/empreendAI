import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const OWNER_EMAIL = 'e2e-products@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Products';
const OTHER_EMAIL = 'e2e-products-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Products Outro';

describe('Products (e2e)', () => {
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
    await prisma.product.deleteMany({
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
    await request(app.getHttpServer()).get('/api/v1/products').expect(401);
  });

  it('cria, lista, busca, atualiza e remove um produto', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Bolo de cenoura',
        category: 'Doces',
        price: 15.5,
        stock: 10,
      })
      .expect(201);

    const created = createResponse.body as { id: string; price: number };
    expect(created.price).toBe(15.5);

    const listResponse = await request(app.getHttpServer())
      .get('/api/v1/products?search=bolo')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const listBody = listResponse.body as { items: unknown[]; total: number };
    expect(listBody.total).toBe(1);
    expect(listBody.items).toHaveLength(1);

    const getResponse = await request(app.getHttpServer())
      .get(`/api/v1/products/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((getResponse.body as { name: string }).name).toBe('Bolo de cenoura');

    const updateResponse = await request(app.getHttpServer())
      .patch(`/api/v1/products/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stock: 3 })
      .expect(200);
    expect((updateResponse.body as { stock: number }).stock).toBe(3);

    await request(app.getHttpServer())
      .delete(`/api/v1/products/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/products/${created.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
  });

  it('rejeita estoque negativo na criação', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Produto inválido', price: 10, stock: -1 })
      .expect(400);
  });

  it('lista produtos filtrando por estoque abaixo de um valor (stockBelow)', async () => {
    const lowStock = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Produto estoque baixo', price: 10, stock: 2 })
      .expect(201);
    const highStock = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Produto estoque alto', price: 10, stock: 100 })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get('/api/v1/products?stockBelow=10')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const ids = (response.body as { items: { id: string }[] }).items.map(
      (item) => item.id,
    );
    expect(ids).toContain((lowStock.body as { id: string }).id);
    expect(ids).not.toContain((highStock.body as { id: string }).id);

    await request(app.getHttpServer())
      .delete(`/api/v1/products/${(lowStock.body as { id: string }).id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
    await request(app.getHttpServer())
      .delete(`/api/v1/products/${(highStock.body as { id: string }).id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });

  it('rejeita stockBelow negativo na listagem', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/products?stockBelow=-1')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
  });

  it('rejeita stockBelow acima do limite permitido', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/products?stockBelow=1000001')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
  });

  it('isola produtos entre negócios diferentes', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Produto do dono', price: 20 })
      .expect(201);

    const created = createResponse.body as { id: string };

    await request(app.getHttpServer())
      .get(`/api/v1/products/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/products/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ stock: 1 })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/products/${created.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);
  });
});
