import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import {
  MAX_REASON_LENGTH,
  SalesService,
} from '../../../src/sales/sales.service';
import { IndicatorsService } from '../../../src/finance/indicators.service';
import { GoalsService } from '../../../src/finance/goals.service';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const OWNER_EMAIL = 'e2e-reversal@empreendai.com';
const OWNER_BUSINESS = 'Negócio E2E Estorno';
const OTHER_EMAIL = 'e2e-reversal-outro@empreendai.com';
const OTHER_BUSINESS = 'Negócio E2E Estorno Outro';

const JULY = '2026-07';
const AUGUST = '2026-08';
const JULY_DATE = new Date('2026-07-10T12:00:00.000Z');
const AUGUST_DATE = new Date('2026-08-05T12:00:00.000Z');

describe('Estorno de venda (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let salesService: SalesService;
  let indicatorsService: IndicatorsService;
  let goalsService: GoalsService;
  let businessId: string;
  let productId: string;
  let token: string;
  let otherToken: string;

  // Cria uma venda com data arbitrária direto no banco: a API não permite
  // registrar venda retroativa, e o ponto do teste é justamente o mês antigo.
  const createSaleAt = async (
    createdAt: Date,
    quantity: number,
    unitPrice: number,
  ) => {
    const sale = await prisma.sale.create({
      data: {
        businessId,
        total: unitPrice * quantity,
        paymentType: 'CASH',
        createdAt,
        items: { create: [{ productId, quantity, unitPrice }] },
      },
      include: { items: true },
    });
    return { saleId: sale.id, itemId: sale.items[0].id };
  };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    salesService = app.get(SalesService);
    indicatorsService = app.get(IndicatorsService);
    goalsService = app.get(GoalsService);

    token = await registerAndLogin(app, OWNER_EMAIL, OWNER_BUSINESS);
    otherToken = await registerAndLogin(app, OTHER_EMAIL, OTHER_BUSINESS);
    businessId = (
      await prisma.business.findFirstOrThrow({
        where: { name: OWNER_BUSINESS },
      })
    ).id;

    productId = (
      await prisma.product.create({
        data: { businessId, name: 'Bolo', price: 25, stock: 100 },
      })
    ).id;
  });

  afterEach(async () => {
    await prisma.reversal.deleteMany({ where: { businessId } });
    await prisma.saleItem.deleteMany({ where: { sale: { businessId } } });
    await prisma.sale.deleteMany({ where: { businessId } });
    await prisma.goal.deleteMany({ where: { businessId } });
    await prisma.product.update({
      where: { id: productId },
      data: { stock: 100 },
    });
  });

  afterAll(async () => {
    await prisma.product.deleteMany({ where: { businessId } });
    await prisma.business.deleteMany({
      where: { name: { in: [OWNER_BUSINESS, OTHER_BUSINESS] } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [OWNER_EMAIL, OTHER_EMAIL] } },
    });
    await app.close();
  });

  it('devolve o estoque e reduz o faturamento do mês da venda', async () => {
    const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

    const stockBefore = (
      await prisma.product.findUniqueOrThrow({ where: { id: productId } })
    ).stock;

    await salesService.reverseItem(businessId, itemId, 1, 'errei a quantidade');

    const stockAfter = (
      await prisma.product.findUniqueOrThrow({ where: { id: productId } })
    ).stock;
    expect(stockAfter).toBe(stockBefore + 1);

    const july = await indicatorsService.getRevenueBreakdown(businessId, JULY);
    expect(july.salesRevenue).toBe(50); // 75 vendidos - 25 estornados
  });

  // O coração da ADR 0002: o estorno corrige o mês em que o erro foi cometido,
  // não o mês em que foi percebido. Um mock nunca provaria isso.
  it('retroage ao mês da venda, sem tocar no mês em que o estorno foi feito', async () => {
    const { itemId } = await createSaleAt(JULY_DATE, 3, 25);
    await createSaleAt(AUGUST_DATE, 2, 25);

    const augustBefore = await indicatorsService.getRevenueBreakdown(
      businessId,
      AUGUST,
    );

    await salesService.reverseItem(businessId, itemId, 3);

    const july = await indicatorsService.getRevenueBreakdown(businessId, JULY);
    const august = await indicatorsService.getRevenueBreakdown(
      businessId,
      AUGUST,
    );

    expect(july.salesRevenue).toBe(0); // julho inteiro estornado
    expect(august.salesRevenue).toBe(augustBefore.salesRevenue); // agosto intacto

    // E o registro guarda as duas datas separadas.
    const reversal = await prisma.reversal.findFirstOrThrow({
      where: { businessId },
    });
    expect(reversal.attributedAt).toEqual(JULY_DATE);
    expect(reversal.createdAt.getTime()).toBeGreaterThan(JULY_DATE.getTime());
  });

  it('não altera o total original da venda no banco', async () => {
    const { saleId, itemId } = await createSaleAt(JULY_DATE, 3, 25);

    await salesService.reverseItem(businessId, itemId, 2);

    const sale = await prisma.sale.findUniqueOrThrow({ where: { id: saleId } });
    expect(Number(sale.total)).toBe(75);

    // O DTO mostra o original e o líquido lado a lado.
    const dto = await salesService.findOne(businessId, saleId);
    expect(dto.total).toBe(75);
    expect(dto.reversedAmount).toBe(50);
    expect(dto.netTotal).toBe(25);
    expect(dto.items[0].quantity).toBe(3);
    expect(dto.items[0].reversedQuantity).toBe(2);
  });

  it('recusa estornar mais do que resta, somando estornos anteriores', async () => {
    const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

    await salesService.reverseItem(businessId, itemId, 2);

    // Já foram 2 de 3: um segundo estorno de 2 excede o que resta.
    await expect(
      salesService.reverseItem(businessId, itemId, 2),
    ).rejects.toThrow();

    const item = await prisma.saleItem.findUniqueOrThrow({
      where: { id: itemId },
    });
    expect(item.reversedQuantity).toBe(2);

    const reversals = await prisma.reversal.count({ where: { businessId } });
    expect(reversals).toBe(1);
  });

  it('não devolve estoque quando o estorno é recusado', async () => {
    const { itemId } = await createSaleAt(JULY_DATE, 1, 25);

    const stockBefore = (
      await prisma.product.findUniqueOrThrow({ where: { id: productId } })
    ).stock;

    await expect(
      salesService.reverseItem(businessId, itemId, 5),
    ).rejects.toThrow();

    const stockAfter = (
      await prisma.product.findUniqueOrThrow({ where: { id: productId } })
    ).stock;
    expect(stockAfter).toBe(stockBefore);
  });

  // Consequência declarada da ADR 0002: retroatividade pode desfazer uma meta
  // que já constava como batida. É o comportamento pretendido — aquele mês
  // sempre esteve errado.
  it('pode desfazer uma meta que constava como batida', async () => {
    const { itemId } = await createSaleAt(JULY_DATE, 4, 25); // 100
    await goalsService.set(businessId, JULY, 100);

    const before = await goalsService.getProgress(businessId, JULY);
    expect(before).toEqual(expect.objectContaining({ achieved: true }));

    await salesService.reverseItem(businessId, itemId, 1);

    const after = await goalsService.getProgress(businessId, JULY);
    expect(after).toEqual(
      expect.objectContaining({ achieved: false, grossRevenue: 75 }),
    );
  });

  it('recusa estornar item de outro negócio', async () => {
    const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

    await expect(
      salesService.reverseItem('outro-negocio-id', itemId, 1),
    ).rejects.toThrow();

    const item = await prisma.saleItem.findUniqueOrThrow({
      where: { id: itemId },
    });
    expect(item.reversedQuantity).toBe(0);
  });

  // Os casos acima batem no Service, onde a regra vive. Estes cobrem o que só
  // existe na borda HTTP: guard, validação de entrada e a tradução das
  // exceções do Nest em código de status.
  describe('via REST', () => {
    const url = (itemId: string) => `/api/v1/sales/items/${itemId}/reversals`;

    it('estorna pela API, devolvendo estoque e corrigindo o mês da venda', async () => {
      const { saleId, itemId } = await createSaleAt(JULY_DATE, 3, 25);

      const stockBefore = (
        await prisma.product.findUniqueOrThrow({ where: { id: productId } })
      ).stock;

      await request(app.getHttpServer())
        .post(url(itemId))
        .set('Authorization', `Bearer ${token}`)
        .send({ quantity: 1, reason: 'errei a quantidade' })
        .expect(204);

      const stockAfter = (
        await prisma.product.findUniqueOrThrow({ where: { id: productId } })
      ).stock;
      expect(stockAfter).toBe(stockBefore + 1);

      const july = await indicatorsService.getRevenueBreakdown(
        businessId,
        JULY,
      );
      expect(july.salesRevenue).toBe(50);

      // A Venda continua intacta; o estorno aparece ao lado dela.
      const sale = await prisma.sale.findUniqueOrThrow({
        where: { id: saleId },
      });
      expect(Number(sale.total)).toBe(75);

      const reversal = await prisma.reversal.findFirstOrThrow({
        where: { businessId },
      });
      expect(reversal.reason).toBe('errei a quantidade');
      expect(reversal.attributedAt).toEqual(JULY_DATE);
    });

    it('aceita estorno sem motivo', async () => {
      const { itemId } = await createSaleAt(JULY_DATE, 2, 25);

      await request(app.getHttpServer())
        .post(url(itemId))
        .set('Authorization', `Bearer ${token}`)
        .send({ quantity: 1 })
        .expect(204);

      const reversal = await prisma.reversal.findFirstOrThrow({
        where: { businessId },
      });
      expect(reversal.reason).toBeNull();
    });

    it('exige autenticação', async () => {
      const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

      await request(app.getHttpServer())
        .post(url(itemId))
        .send({ quantity: 1 })
        .expect(401);

      const item = await prisma.saleItem.findUniqueOrThrow({
        where: { id: itemId },
      });
      expect(item.reversedQuantity).toBe(0);
    });

    it('recusa quantidade fracionária, zero ou negativa', async () => {
      const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

      for (const quantity of [0, -1, 1.5]) {
        await request(app.getHttpServer())
          .post(url(itemId))
          .set('Authorization', `Bearer ${token}`)
          .send({ quantity })
          .expect(400);
      }

      const reversals = await prisma.reversal.count({ where: { businessId } });
      expect(reversals).toBe(0);
    });

    it('recusa motivo acima do limite', async () => {
      const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

      await request(app.getHttpServer())
        .post(url(itemId))
        .set('Authorization', `Bearer ${token}`)
        .send({ quantity: 1, reason: 'x'.repeat(MAX_REASON_LENGTH + 1) })
        .expect(400);

      const reversals = await prisma.reversal.count({ where: { businessId } });
      expect(reversals).toBe(0);
    });

    it('responde 404 para item de venda inexistente', async () => {
      await request(app.getHttpServer())
        .post(url('11111111-1111-1111-1111-111111111111'))
        .set('Authorization', `Bearer ${token}`)
        .send({ quantity: 1 })
        .expect(404);
    });

    // 404 e não 403: o item existe, mas não para quem está perguntando.
    // Responder 403 confirmaria a existência de um recurso de outro negócio.
    it('responde 404 ao estornar item de outro negócio', async () => {
      const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

      await request(app.getHttpServer())
        .post(url(itemId))
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ quantity: 1 })
        .expect(404);

      const item = await prisma.saleItem.findUniqueOrThrow({
        where: { id: itemId },
      });
      expect(item.reversedQuantity).toBe(0);
    });

    it('responde 409 ao exceder o que resta da venda', async () => {
      const { itemId } = await createSaleAt(JULY_DATE, 3, 25);

      await request(app.getHttpServer())
        .post(url(itemId))
        .set('Authorization', `Bearer ${token}`)
        .send({ quantity: 2 })
        .expect(204);

      await request(app.getHttpServer())
        .post(url(itemId))
        .set('Authorization', `Bearer ${token}`)
        .send({ quantity: 2 })
        .expect(409);

      const item = await prisma.saleItem.findUniqueOrThrow({
        where: { id: itemId },
      });
      expect(item.reversedQuantity).toBe(2);
    });
  });
});
