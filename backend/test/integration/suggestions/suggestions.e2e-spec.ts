import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { SuggestionType } from '../../../src/suggestions/enums/suggestion-type.enum';
import { createTestApp } from '../support/app-factory';
import { registerAndLogin } from '../support/auth-helper';

const BUSINESS_A = 'E2E Suggestions A';
const BUSINESS_B = 'E2E Suggestions B';
const EMAIL_A = 'e2e-suggestions-a@empreendai.com';
const EMAIL_B = 'e2e-suggestions-b@empreendai.com';

interface SuggestionResponse {
  type: SuggestionType;
  title: string;
  description: string;
  prompt: string;
}

describe('Suggestions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tokenA = await registerAndLogin(app, EMAIL_A, BUSINESS_A);
    tokenB = await registerAndLogin(app, EMAIL_B, BUSINESS_B);
  });

  afterAll(async () => {
    await prisma.product.deleteMany({
      where: { business: { name: { in: [BUSINESS_A, BUSINESS_B] } } },
    });
    await prisma.expense.deleteMany({
      where: { business: { name: { in: [BUSINESS_A, BUSINESS_B] } } },
    });
    // Business antes de User: Business.ownerId referencia User, então a
    // ordem inversa viola a FK. O filtro do User é por e-mail porque o
    // negócio já não existe para relacionar.
    await prisma.business.deleteMany({
      where: { name: { in: [BUSINESS_A, BUSINESS_B] } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [EMAIL_A, EMAIL_B] } },
    });
    await app.close();
  });

  const getSuggestions = (token: string) =>
    request(app.getHttpServer())
      .get('/api/v1/suggestions')
      .set('Authorization', `Bearer ${token}`);

  it('exige autenticação', async () => {
    await request(app.getHttpServer()).get('/api/v1/suggestions').expect(401);
  });

  it('não sugere nada para um negócio recém-criado', async () => {
    const response = await getSuggestions(tokenA).expect(200);
    expect(response.body).toEqual([]);
  });

  it('sugere reposição quando um produto do negócio está com estoque baixo', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Coxinha E2E', price: 8.5, stock: 1 })
      .expect(201);

    const response = await getSuggestions(tokenA).expect(200);
    const suggestions = response.body as SuggestionResponse[];

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].type).toBe(SuggestionType.LOW_STOCK);
    expect(suggestions[0].description).toContain('Coxinha E2E');
    expect(suggestions[0].prompt.length).toBeGreaterThan(0);
  });

  it('não vaza o estoque baixo do negócio A para o negócio B', async () => {
    const response = await getSuggestions(tokenB).expect(200);
    expect(response.body).toEqual([]);
  });

  it('sugere revisar despesas quando o mês fecha no vermelho', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ description: 'Aluguel E2E', amount: 900, category: 'Fixo' })
      .expect(201);

    const response = await getSuggestions(tokenB).expect(200);
    const suggestions = response.body as SuggestionResponse[];

    expect(suggestions.map((s) => s.type)).toEqual([
      SuggestionType.NEGATIVE_PROFIT,
    ]);
  });
});
