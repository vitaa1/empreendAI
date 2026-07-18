import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import {
  ConflictException,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let authService: AuthService;
  let prisma: { user: { findUnique: jest.Mock; create: jest.Mock } };
  let jwtService: JwtService;

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: JwtService,
          useValue: new JwtService({ secret: 'test-secret' }),
        },
      ],
    }).compile();

    authService = moduleRef.get(AuthService);
    jwtService = moduleRef.get(JwtService);
  });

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
        password: hashedPassword,
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });

      const tokens = await authService.login({
        email: 'demo@empreendai.com',
        password: 'senha12345',
      });

      expect(tokens.accessToken).toEqual(expect.any(String));
      expect(tokens.refreshToken).toEqual(expect.any(String));

      const decoded = jwtService.decode(tokens.accessToken) as {
        sub: string;
        email: string;
        businessId: string;
      };
      expect(decoded.sub).toBe('user-1');
      expect(decoded.businessId).toBe('biz-1');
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
