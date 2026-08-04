import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { GoalsService } from '../../../src/finance/goals.service';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const MONTH = '2026-07';
const CREATED_AT = new Date('2026-07-15T12:00:00Z');

const OWNER_EMAIL = 'e2e-goals@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Metas';
const OTHER_EMAIL = 'e2e-goals-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Metas Outro';

// A Meta não tem controller REST — é operada pelo agente. O teste bate no
// Service contra o banco real, que é onde a persistência de fato acontece.
describe('Goals (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let goalsService: GoalsService;
  let businessIdA: string;
  let businessIdB: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    goalsService = app.get(GoalsService);

    await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
    await registerAndLogin(app, OTHER_EMAIL, OTHER_BUSINESS);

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
});
