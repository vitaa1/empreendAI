import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../../src/app.module';
import { PrismaService } from '../../../src/prisma/prisma.service';

const OWNER_EMAIL = 'e2e-products@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Products';
const OTHER_EMAIL = 'e2e-products-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Products Outro';

describe('Products (e2e)', () => {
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
