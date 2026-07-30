import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConflictException,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

const ACCESS_SECRET = 'test-secret';
const REFRESH_SECRET = 'test-refresh-secret';

describe('AuthService', () => {
  let authService: AuthService;
  let prisma: {
    user: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  };
  let jwtService: JwtService;

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const configValues: Record<string, string> = {
      JWT_REFRESH_SECRET: REFRESH_SECRET,
    };
    const configService = {
      get: jest.fn(
        (key: string, fallback?: string) => configValues[key] ?? fallback,
      ),
      getOrThrow: jest.fn((key: string) => {
        const value = configValues[key];
        if (!value) throw new Error(`env ausente nos testes: ${key}`);
        return value;
      }),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: JwtService,
          useValue: new JwtService({ secret: ACCESS_SECRET }),
        },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    authService = moduleRef.get(AuthService);
    jwtService = moduleRef.get(JwtService);
  });

  function mockUserWithBusiness(
    overrides: { refreshTokenHash?: string | null } = {},
  ) {
    return {
      id: 'user-1',
      email: 'demo@empreendai.com',
      name: 'Demo',
      password: 'irrelevante-aqui',
      business: { id: 'biz-1', name: 'Loja da Demo' },
      refreshTokenHash: overrides.refreshTokenHash ?? null,
    };
  }

  describe('register', () => {
    it('cria um usuário com senha hasheada quando o e-mail não existe', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        password: 'hashed-value',
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });

      const result = await authService.register({
        email: 'demo@empreendai.com',
        password: 'senha12345',
        name: 'Demo',
        businessName: 'Loja da Demo',
      });

      expect(result).toEqual({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });
      expect(result.password).toBeUndefined();

      const createArgs = prisma.user.create.mock.calls[0][0] as {
        data: { password: string };
      };
      expect(createArgs.data.password).not.toBe('senha12345');
    });

    it('lança ConflictException quando o e-mail já existe', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });

      await expect(
        authService.register({
          email: 'demo@empreendai.com',
          password: 'senha12345',
          name: 'Demo',
          businessName: 'Loja da Demo',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('retorna tokens com businessId no payload quando as credenciais são válidas', async () => {
      const hashedPassword = await bcrypt.hash('senha12345', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        password: hashedPassword,
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });
      prisma.user.update.mockResolvedValue({});

      const tokens = await authService.login({
        email: 'demo@empreendai.com',
        password: 'senha12345',
      });

      expect(tokens.accessToken).toEqual(expect.any(String));
      expect(tokens.refreshToken).toEqual(expect.any(String));
      expect(tokens.user).toEqual({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });

      const decoded = jwtService.decode(tokens.accessToken) as {
        sub: string;
        email: string;
        businessId: string;
      };
      expect(decoded.sub).toBe('user-1');
      expect(decoded.businessId).toBe('biz-1');
    });

    it('persiste o hash do refresh token gerado, nunca o token cru', async () => {
      const hashedPassword = await bcrypt.hash('senha12345', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        password: hashedPassword,
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });
      prisma.user.update.mockResolvedValue({});

      const tokens = await authService.login({
        email: 'demo@empreendai.com',
        password: 'senha12345',
      });

      expect(prisma.user.update).toHaveBeenCalledTimes(1);
      const updateArgs = prisma.user.update.mock.calls[0][0] as {
        where: { id: string };
        data: { refreshTokenHash: string };
      };
      expect(updateArgs.where).toEqual({ id: 'user-1' });
      expect(updateArgs.data.refreshTokenHash).not.toBe(tokens.refreshToken);
      expect(updateArgs.data.refreshTokenHash).toBe(
        sha256(tokens.refreshToken),
      );
    });

    it('assina o refresh token com um secret diferente do access token', async () => {
      const hashedPassword = await bcrypt.hash('senha12345', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        password: hashedPassword,
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });
      prisma.user.update.mockResolvedValue({});

      const tokens = await authService.login({
        email: 'demo@empreendai.com',
        password: 'senha12345',
      });

      expect(() =>
        jwtService.verify(tokens.refreshToken, { secret: ACCESS_SECRET }),
      ).toThrow();
      const payload = jwtService.verify<{ type: string }>(tokens.refreshToken, {
        secret: REFRESH_SECRET,
      });
      expect(payload.type).toBe('refresh');
    });

    it('lança UnauthorizedException quando o usuário não existe', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.login({ email: 'ninguem@empreendai.com', password: 'x' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lança UnauthorizedException quando a senha está errada', async () => {
      const hashedPassword = await bcrypt.hash('senha-correta', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        password: hashedPassword,
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });

      await expect(
        authService.login({
          email: 'demo@empreendai.com',
          password: 'senha-errada',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lança InternalServerErrorException quando o usuário não tem negócio', async () => {
      const hashedPassword = await bcrypt.hash('senha12345', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        password: hashedPassword,
        business: null,
      });

      await expect(
        authService.login({
          email: 'demo@empreendai.com',
          password: 'senha12345',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('refreshTokens', () => {
    async function loginAndGetTokens() {
      const hashedPassword = await bcrypt.hash('senha12345', 10);
      const stored = mockUserWithBusiness();
      prisma.user.findUnique.mockResolvedValueOnce({
        ...stored,
        password: hashedPassword,
      });
      prisma.user.update.mockImplementation(
        ({ data }: { data: { refreshTokenHash: string | null } }) => {
          stored.refreshTokenHash = data.refreshTokenHash;
          return Promise.resolve(stored);
        },
      );
      prisma.user.updateMany.mockImplementation(
        ({
          data,
        }: {
          where: { refreshTokenHash: string };
          data: { refreshTokenHash: string };
        }) => {
          stored.refreshTokenHash = data.refreshTokenHash;
          return Promise.resolve({ count: 1 });
        },
      );
      const tokens = await authService.login({
        email: 'demo@empreendai.com',
        password: 'senha12345',
      });
      return { tokens, stored };
    }

    it('rotaciona o par de tokens quando o refresh token é válido', async () => {
      const { tokens, stored } = await loginAndGetTokens();
      prisma.user.findUnique.mockResolvedValue(stored);

      const rotated = await authService.refreshTokens(tokens.refreshToken);

      expect(rotated.accessToken).toEqual(expect.any(String));
      expect(rotated.refreshToken).not.toBe(tokens.refreshToken);
      expect(stored.refreshTokenHash).toBe(sha256(rotated.refreshToken));
    });

    it('invalida o token antigo depois de uma rotação (não reutilizável)', async () => {
      const { tokens, stored } = await loginAndGetTokens();
      prisma.user.findUnique.mockResolvedValue(stored);
      await authService.refreshTokens(tokens.refreshToken);

      // O hash salvo agora é o do token novo — reapresentar o antigo cai
      // no mesmo caminho de reuso detectado.
      prisma.user.findUnique.mockResolvedValue(stored);
      await expect(
        authService.refreshTokens(tokens.refreshToken),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lança UnauthorizedException para um token inválido/malformado', async () => {
      await expect(authService.refreshTokens('token-invalido')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('lança UnauthorizedException quando o token foi assinado com o secret de access', async () => {
      const accessSignedToken = jwtService.sign(
        { sub: 'user-1', email: 'demo@empreendai.com', businessId: 'biz-1' },
        { secret: ACCESS_SECRET },
      );

      await expect(
        authService.refreshTokens(accessSignedToken),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lança UnauthorizedException quando o usuário não tem sessão de refresh ativa', async () => {
      const { tokens } = await loginAndGetTokens();
      prisma.user.findUnique.mockResolvedValue(
        mockUserWithBusiness({ refreshTokenHash: null }),
      );

      await expect(
        authService.refreshTokens(tokens.refreshToken),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('detecta reuso (hash não bate), invalida a sessão e loga o evento', async () => {
      const { tokens, stored } = await loginAndGetTokens();
      // Simula que este refresh já foi rotacionado por outra requisição:
      // o hash salvo agora é de OUTRO token, não mais do que está em mãos.
      prisma.user.findUnique.mockResolvedValue({
        ...stored,
        refreshTokenHash: sha256('outro-refresh-token'),
      });
      prisma.user.update.mockResolvedValue({});

      await expect(
        authService.refreshTokens(tokens.refreshToken),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { refreshTokenHash: null },
      });
    });

    it('lança UnauthorizedException quando o token tem o secret certo mas o type errado', async () => {
      const { stored } = await loginAndGetTokens();
      prisma.user.findUnique.mockResolvedValue(stored);
      // Assinado com JWT_REFRESH_SECRET (correto), mas sem a claim
      // type:'refresh' — exercita especificamente o guard de tipo, não o
      // de assinatura (que é o que o teste de "secret de access" cobre).
      const wrongTypeToken = jwtService.sign(
        { sub: 'user-1', email: 'demo@empreendai.com', businessId: 'biz-1' },
        { secret: REFRESH_SECRET },
      );

      await expect(authService.refreshTokens(wrongTypeToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejeita a rotação perdedora de uma corrida entre duas requisições concorrentes, sem derrubar a vencedora', async () => {
      const { tokens, stored } = await loginAndGetTokens();
      prisma.user.findUnique.mockResolvedValue(stored);
      // Simula: entre a leitura do hash e esta escrita, outra requisição já
      // rotacionou o MESMO token válido (updateMany não afeta linha nenhuma
      // porque a condição where.refreshTokenHash não bate mais).
      prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(
        authService.refreshTokens(tokens.refreshToken),
      ).rejects.toThrow(UnauthorizedException);

      // Diferente do reuso de verdade: a corrida não pode invalidar a
      // sessão (a requisição concorrente que venceu continua válida).
      expect(prisma.user.update).not.toHaveBeenCalledWith(
        expect.objectContaining({ data: { refreshTokenHash: null } }),
      );
    });
  });

  describe('logout', () => {
    it('limpa o hash de refresh do usuário', async () => {
      prisma.user.update.mockResolvedValue({});

      await authService.logout('user-1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { refreshTokenHash: null },
      });
    });
  });

  describe('getSafeUserById', () => {
    it('lança UnauthorizedException quando o usuário não existe', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.getSafeUserById('id-inexistente'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lança InternalServerErrorException quando o usuário não tem negócio', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        password: 'hashed-value',
        business: null,
      });

      await expect(authService.getSafeUserById('user-1')).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('retorna SafeUser quando o usuário e negócio existem', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        password: 'hashed-value',
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });

      const result = await authService.getSafeUserById('user-1');

      expect(result).toEqual({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });
      expect(result.password).toBeUndefined();
    });
  });
});
