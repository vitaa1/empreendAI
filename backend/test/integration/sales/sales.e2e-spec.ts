import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../../src/app.module';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { PaymentType } from '../../../src/sales/enums/payment-type.enum';

const OWNER_EMAIL = 'e2e-sales@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Sales';
const OTHER_EMAIL = 'e2e-sales-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Sales Outro';

describe('Sales (e2e)', () => {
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

  const createProduct = async (
    token: string,
    body: Record<string, unknown>,
  ) => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send(body)
      .expect(201);
    return response.body as { id: string; stock: number };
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
    await prisma.business.deleteMany({
      where: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [OWNER_EMAIL, OTHER_EMAIL] } },
    });
    await app.close();
  });

  it('rejeita acesso sem token', async () => {
    await request(app.getHttpServer()).get('/api/v1/sales').expect(401);
  });

  it('registra uma venda, calcula o total e dá baixa no estoque', async () => {
    const product = await createProduct(ownerToken, {
      name: 'Refrigerante',
      price: 6,
      stock: 10,
    });

    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: PaymentType.CASH,
        items: [{ productId: product.id, quantity: 3 }],
      })
      .expect(201);

    const sale = createResponse.body as {
      id: string;
      total: number;
      items: { productId: string; unitPrice: number; quantity: number }[];
    };
    expect(sale.total).toBe(18);
    expect(sale.items).toHaveLength(1);
    expect(sale.items[0].unitPrice).toBe(6);

    const productResponse = await request(app.getHttpServer())
      .get(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((productResponse.body as { stock: number }).stock).toBe(7);

    const getResponse = await request(app.getHttpServer())
      .get(`/api/v1/sales/${sale.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((getResponse.body as { id: string }).id).toBe(sale.id);
  });

  it('rejeita venda quando o estoque é insuficiente e não altera o estoque', async () => {
    const product = await createProduct(ownerToken, {
      name: 'Água',
      price: 3,
      stock: 2,
    });

    await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: PaymentType.PIX,
        items: [{ productId: product.id, quantity: 5 }],
      })
      .expect(409);

    const productResponse = await request(app.getHttpServer())
      .get(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((productResponse.body as { stock: number }).stock).toBe(2);
  });

  it('isola vendas entre negócios diferentes', async () => {
    const product = await createProduct(ownerToken, {
      name: 'Salgado',
      price: 4,
      stock: 5,
    });

    await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        paymentType: PaymentType.CARD,
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(404);

    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        paymentType: PaymentType.CARD,
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(201);
    const sale = createResponse.body as { id: string };

    await request(app.getHttpServer())
      .get(`/api/v1/sales/${sale.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);
  });
});
