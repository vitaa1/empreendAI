import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../../src/app.module';
import { PrismaService } from '../../../src/prisma/prisma.service';

const OWNER_EMAIL = 'e2e-customers@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Customers';
const OTHER_EMAIL = 'e2e-customers-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Customers Outro';

describe('Customers (e2e)', () => {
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
