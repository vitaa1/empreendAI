import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { GoalsService } from '../../../src/finance/goals.service';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const MONTH = '2026-07';
const CREATED_AT = new Date('2026-07-15T12:00:00Z');

// Mês exclusivo dos testes de REST: os de Service já ocupam 2026-07/08/09, e
// compartilhar mês acoplaria os dois blocos pela ordem de execução.
const REST_MONTH = '2026-10';
const REST_CREATED_AT = new Date('2026-10-10T12:00:00Z');
const REST_SALE_TOTAL = 300;

const OWNER_EMAIL = 'e2e-goals@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Metas';
const OTHER_EMAIL = 'e2e-goals-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Metas Outro';

describe('Goals (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let goalsService: GoalsService;
  let businessIdA: string;
  let businessIdB: string;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    goalsService = app.get(GoalsService);

    tokenA = await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
    tokenB = await registerAndLogin(app, OTHER_EMAIL, OTHER_BUSINESS);

    businessIdA = (
      await prisma.business.findFirstOrThrow({
        where: { name: OWNER_BUSINESS },
      })
    ).id;
    businessIdB = (
      await prisma.business.findFirstOrThrow({
        where: { name: OTHER_BUSINESS },
      })
    ).id;

    await prisma.sale.create({
      data: {
        businessId: businessIdA,
        total: 600,
        paymentType: 'CASH',
        createdAt: CREATED_AT,
      },
    });

    await prisma.sale.create({
      data: {
        businessId: businessIdA,
        total: REST_SALE_TOTAL,
        paymentType: 'CASH',
        createdAt: REST_CREATED_AT,
      },
    });
  });

  afterAll(async () => {
    await prisma.goal.deleteMany({
      where: { business: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } } },
    });
    await prisma.sale.deleteMany({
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

  it('devolve defined: false enquanto não há meta gravada para o mês', async () => {
    const progress = await goalsService.getProgress(businessIdA, MONTH);

    expect(progress).toEqual({ defined: false, month: MONTH });
  });

  it('persiste a meta e calcula o progresso contra o faturamento real do mês', async () => {
    await goalsService.set(businessIdA, MONTH, 1000);

    // Lê de volta do banco, não do retorno do set: é a persistência que
    // está sob teste, não o valor que o próprio método devolveu.
    const stored = await prisma.goal.findUniqueOrThrow({
      where: { businessId_month: { businessId: businessIdA, month: MONTH } },
    });
    expect(Number(stored.targetRevenue)).toBe(1000);

    const progress = await goalsService.getProgress(businessIdA, MONTH);

    expect(progress).toEqual({
      defined: true,
      month: MONTH,
      targetRevenue: 1000,
      grossRevenue: 600,
      progressPercentage: 60,
      remainingToTarget: 400,
      achieved: false,
    });
  });

  it('substitui a meta do mês em vez de criar uma segunda', async () => {
    await goalsService.set(businessIdA, MONTH, 1000);
    await goalsService.set(businessIdA, MONTH, 2000);

    const goals = await prisma.goal.findMany({
      where: { businessId: businessIdA, month: MONTH },
    });

    expect(goals).toHaveLength(1);
    expect(Number(goals[0].targetRevenue)).toBe(2000);
  });

  it('isola a meta entre negócios diferentes', async () => {
    await goalsService.set(businessIdA, MONTH, 1000);

    const otherProgress = await goalsService.getProgress(businessIdB, MONTH);

    expect(otherProgress).toEqual({ defined: false, month: MONTH });
  });

  it('mantém metas de meses distintos lado a lado', async () => {
    await goalsService.set(businessIdA, '2026-07', 1000);
    await goalsService.set(businessIdA, '2026-08', 3000);

    const july = await goalsService.getProgress(businessIdA, '2026-07');
    const august = await goalsService.getProgress(businessIdA, '2026-08');

    expect(july).toEqual(expect.objectContaining({ targetRevenue: 1000 }));
    expect(august).toEqual(expect.objectContaining({ targetRevenue: 3000 }));
  });

  it('recusa meta zero ou negativa, sem gravar nada', async () => {
    await expect(goalsService.set(businessIdA, '2026-09', 0)).rejects.toThrow();

    const goal = await prisma.goal.findUnique({
      where: {
        businessId_month: { businessId: businessIdA, month: '2026-09' },
      },
    });
    expect(goal).toBeNull();
  });

  // A Meta também é operada pelo agente, mas o contrato HTTP tem defesas
  // próprias que o Service não exerce: guard de autenticação, validação do
  // formato do mês na URL e o businessId vindo do token, nunca do cliente.
  describe('via REST', () => {
    const url = `/api/v1/finance/goals/${REST_MONTH}`;

    // Declarado antes dos que gravam: este só é honesto enquanto o mês
    // ainda não tem meta.
    it('responde defined: false enquanto o mês não tem meta', async () => {
      const response = await request(app.getHttpServer())
        .get(`${url}/progress`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(response.body).toEqual({ defined: false, month: REST_MONTH });
    });

    it('exige autenticação nos dois endpoints', async () => {
      await request(app.getHttpServer())
        .put(url)
        .send({ targetRevenue: 1000 })
        .expect(401);

      await request(app.getHttpServer()).get(`${url}/progress`).expect(401);
    });

    it('recusa mês fora do formato YYYY-MM', async () => {
      await request(app.getHttpServer())
        .put('/api/v1/finance/goals/outubro')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetRevenue: 1000 })
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/v1/finance/goals/2026-13/progress')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(400);
    });

    it('recusa meta zero ou negativa, sem gravar nada', async () => {
      // Mês próprio: se a validação falhasse, o lixo não contaminaria os
      // testes de gravação abaixo.
      const spare = '/api/v1/finance/goals/2026-11';

      await request(app.getHttpServer())
        .put(spare)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetRevenue: 0 })
        .expect(400);

      await request(app.getHttpServer())
        .put(spare)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetRevenue: -50 })
        .expect(400);

      const goal = await prisma.goal.findUnique({
        where: {
          businessId_month: { businessId: businessIdA, month: '2026-11' },
        },
      });
      expect(goal).toBeNull();
    });

    // A coluna é Decimal(10,2). Sem teto na validação, o valor chegava ao
    // Prisma e estourava como erro de banco: 500 para o que é entrada
    // inválida do cliente.
    it('recusa meta acima do que a coluna comporta, com 400 e não 500', async () => {
      await request(app.getHttpServer())
        .put('/api/v1/finance/goals/2026-11')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetRevenue: 1e12 })
        .expect(400);

      const goal = await prisma.goal.findUnique({
        where: {
          businessId_month: { businessId: businessIdA, month: '2026-11' },
        },
      });
      expect(goal).toBeNull();
    });

    it('grava a meta do mês e devolve o que ficou persistido', async () => {
      const response = await request(app.getHttpServer())
        .put(url)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetRevenue: 1000 })
        .expect(200);

      expect(response.body).toEqual({
        month: REST_MONTH,
        targetRevenue: 1000,
      });

      const stored = await prisma.goal.findUniqueOrThrow({
        where: {
          businessId_month: { businessId: businessIdA, month: REST_MONTH },
        },
      });
      expect(Number(stored.targetRevenue)).toBe(1000);
    });

    // PUT é idempotente de propósito: `set` é upsert na chave (businessId,
    // month), então repetir a chamada substitui a meta em vez de criar uma
    // segunda para o mesmo mês.
    it('substitui a meta ao repetir o PUT, sem criar uma segunda linha', async () => {
      await request(app.getHttpServer())
        .put(url)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetRevenue: 600 })
        .expect(200);

      const goals = await prisma.goal.findMany({
        where: { businessId: businessIdA, month: REST_MONTH },
      });

      expect(goals).toHaveLength(1);
      expect(Number(goals[0].targetRevenue)).toBe(600);
    });

    it('calcula o progresso contra o faturamento real do mês', async () => {
      const response = await request(app.getHttpServer())
        .get(`${url}/progress`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(response.body).toEqual({
        defined: true,
        month: REST_MONTH,
        targetRevenue: 600,
        grossRevenue: REST_SALE_TOTAL,
        progressPercentage: 50,
        remainingToTarget: 300,
        achieved: false,
      });
    });

    // O businessId sai do token, nunca da requisição: sem isto, um negócio
    // leria a meta do outro só sabendo o mês.
    it('não vaza a meta de um negócio para outro', async () => {
      const response = await request(app.getHttpServer())
        .get(`${url}/progress`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      expect(response.body).toEqual({ defined: false, month: REST_MONTH });
    });
  });
});
