import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../../src/app.module';
import { PrismaService } from '../../../src/prisma/prisma.service';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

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
  });

  afterAll(async () => {
    await prisma.business.deleteMany({ where: { name: 'Negócio E2E' } });
    await prisma.user.deleteMany({ where: { email: 'e2e@empreendai.com' } });
    await app.close();
  });

  it('registra, faz login e consulta /api/v1/auth/me com o token', async () => {
    const registerResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'e2e@empreendai.com',
        password: 'senha12345',
        name: 'Usuário E2E',
        businessName: 'Negócio E2E',
      })
      .expect(201);

    const registerBody = registerResponse.body as {
      email: string;
      password?: string;
    };
    expect(registerBody.email).toBe('e2e@empreendai.com');
    expect(registerBody.password).toBeUndefined();

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'e2e@empreendai.com', password: 'senha12345' })
      .expect(200);

    const loginBody = loginResponse.body as { accessToken: string };
    expect(loginBody.accessToken).toEqual(expect.any(String));

    const meResponse = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginBody.accessToken}`)
      .expect(200);

    const meBody = meResponse.body as {
      email: string;
      business: { name: string };
    };
    expect(meBody.email).toBe('e2e@empreendai.com');
    expect(meBody.business.name).toBe('Negócio E2E');
  });

  it('rejeita /api/v1/auth/me sem token', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });
});
