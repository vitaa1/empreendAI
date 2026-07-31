import type { INestApplication } from '@nestjs/common';
import { configureApp } from './configure-app';

function fakeApp(): jest.Mocked<
  Pick<
    INestApplication,
    'enableCors' | 'use' | 'setGlobalPrefix' | 'useGlobalPipes'
  >
> {
  return {
    enableCors: jest.fn(),
    use: jest.fn(),
    setGlobalPrefix: jest.fn(),
    useGlobalPipes: jest.fn(),
  } as never;
}

describe('configureApp', () => {
  const originalFrontendUrl = process.env.FRONTEND_URL;

  afterEach(() => {
    process.env.FRONTEND_URL = originalFrontendUrl;
  });

  it('habilita CORS com credentials para o FRONTEND_URL configurado', () => {
    process.env.FRONTEND_URL = 'https://exemplo.com';
    const app = fakeApp();

    configureApp(app as unknown as INestApplication);

    expect(app.enableCors).toHaveBeenCalledWith({
      origin: 'https://exemplo.com',
      credentials: true,
    });
  });

  it('cai no localhost:3000 quando FRONTEND_URL não está definida', () => {
    delete process.env.FRONTEND_URL;
    const app = fakeApp();

    configureApp(app as unknown as INestApplication);

    expect(app.enableCors).toHaveBeenCalledWith({
      origin: 'http://localhost:3000',
      credentials: true,
    });
  });

  it('registra o cookie-parser como middleware', () => {
    const app = fakeApp();

    configureApp(app as unknown as INestApplication);

    expect(app.use).toHaveBeenCalledTimes(1);
  });

  it('define o prefixo global excluindo a raiz', () => {
    const app = fakeApp();

    configureApp(app as unknown as INestApplication);

    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api/v1', {
      exclude: ['/'],
    });
  });

  it('registra o ValidationPipe global', () => {
    const app = fakeApp();

    configureApp(app as unknown as INestApplication);

    expect(app.useGlobalPipes).toHaveBeenCalledTimes(1);
  });
});
