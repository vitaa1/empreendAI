import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { SimulationService } from '../../../src/simulation/simulation.service';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const MONTH = '2026-07';
const CREATED_AT = new Date('2026-07-15T12:00:00Z');

const OWNER_EMAIL = 'e2e-simulation@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Simulação';
const OTHER_EMAIL = 'e2e-simulation-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Simulação Outro';

describe('Simulation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let simulationService: SimulationService;
  let businessIdA: string;
  let businessIdB: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    simulationService = app.get(SimulationService);

    await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
    await registerAndLogin(app, OTHER_EMAIL, OTHER_BUSINESS);

    const businessA = await prisma.business.findFirstOrThrow({
      where: { name: OWNER_BUSINESS },
    });
    const businessB = await prisma.business.findFirstOrThrow({
      where: { name: OTHER_BUSINESS },
    });
    businessIdA = businessA.id;
    businessIdB = businessB.id;

    // Tenant A: venda maior. Tenant B: venda menor. Se a simulação de A
    // vazasse dado de B (ou vice-versa), o faturamento base não bateria.
    await prisma.sale.create({
      data: {
        businessId: businessIdA,
        total: 1000,
        paymentType: 'CASH',
        createdAt: CREATED_AT,
      },
    });
    await prisma.sale.create({
      data: {
        businessId: businessIdB,
        total: 200,
        paymentType: 'CASH',
        createdAt: CREATED_AT,
      },
    });
    await prisma.expense.create({
      data: {
        businessId: businessIdA,
        description: 'Fixture despesa A',
        amount: 400,
        // Explícito: a simulação projeta sobre Lucro, e Lucro só conta
        // despesa paga. Depender do default aqui esconderia a premissa.
        paid: true,
        createdAt: CREATED_AT,
      },
    });
  });

  afterAll(async () => {
    await prisma.sale.deleteMany({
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

  it('projeta com base só nos dados do próprio negócio, isolando o outro tenant', async () => {
    const result = await simulationService.simulateScenario(businessIdA, {
      month: MONTH,
      priceChangePercent: 10,
    });

    // 1000 de venda, 400 de despesa — não os 200 do tenant B.
    expect(result.baseline.grossRevenue).toBe(1000);
    expect(result.baseline.totalExpenses).toBe(400);
    expect(result.projected.grossRevenue).toBe(1100);
  });

  it('tenant B não enxerga a venda nem a despesa do tenant A', async () => {
    const result = await simulationService.simulateScenario(businessIdB, {
      month: MONTH,
      priceChangePercent: 10,
    });

    expect(result.baseline.grossRevenue).toBe(200);
    expect(result.baseline.totalExpenses).toBe(0);
  });

  // A simulação é só leitura — a invariante que sustenta ANALYST como
  // fallback seguro do router (ver tools.provider.ts) depende disso.
  it('não grava nenhum registro no banco ao simular', async () => {
    const countsBefore = await Promise.all([
      prisma.sale.count({ where: { businessId: businessIdA } }),
      prisma.expense.count({ where: { businessId: businessIdA } }),
      prisma.otherRevenue.count({ where: { businessId: businessIdA } }),
    ]);

    await simulationService.simulateScenario(businessIdA, {
      month: MONTH,
      priceChangePercent: 10,
      expenseChangePercent: -5,
    });

    const countsAfter = await Promise.all([
      prisma.sale.count({ where: { businessId: businessIdA } }),
      prisma.expense.count({ where: { businessId: businessIdA } }),
      prisma.otherRevenue.count({ where: { businessId: businessIdA } }),
    ]);

    expect(countsAfter).toEqual(countsBefore);
  });
});
