import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.business.deleteMany({ where: { name: 'Negócio E2E' } });
    await prisma.user.deleteMany({ where: { email: 'e2e@empreendai.com' } });
    await app.close();
  });

  it('registra, faz login e consulta /auth/me com o token', async () => {
    const registerResponse = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'e2e@empreendai.com',
        password: 'senha12345',
        name: 'Usuário E2E',
        businessName: 'Negócio E2E',
      })
      .expect(201);

    expect(registerResponse.body.email).toBe('e2e@empreendai.com');
    expect(registerResponse.body.password).toBeUndefined();

    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'e2e@empreendai.com', password: 'senha12345' })
      .expect(201);

    expect(loginResponse.body.accessToken).toEqual(expect.any(String));

    const meResponse = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${loginResponse.body.accessToken}`)
      .expect(200);

    expect(meResponse.body.email).toBe('e2e@empreendai.com');
    expect(meResponse.body.business.name).toBe('Negócio E2E');
  });

  it('rejeita /auth/me sem token', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });
});
