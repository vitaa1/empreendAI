import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  function buildStrategy(): JwtStrategy {
    const configService = {
      getOrThrow: () => 'test-secret',
    } as unknown as ConfigService;
    return new JwtStrategy(configService);
  }

  it('aceita um payload de access token', () => {
    const strategy = buildStrategy();
    const payload = {
      sub: 'user-1',
      email: 'demo@empreendai.com',
      businessId: 'biz-1',
      type: 'access' as const,
    };

    expect(strategy.validate(payload)).toEqual(payload);
  });

  // Defesa em profundidade: se JWT_SECRET e JWT_REFRESH_SECRET algum dia
  // coincidirem por erro de configuração, um refresh token não pode ainda
  // assim autenticar requisições normais só porque a assinatura bate.
  it('rejeita um payload de refresh token', () => {
    const strategy = buildStrategy();
    const payload = {
      sub: 'user-1',
      email: 'demo@empreendai.com',
      businessId: 'biz-1',
      type: 'refresh' as const,
    };

    expect(() => strategy.validate(payload)).toThrow(UnauthorizedException);
  });
});
