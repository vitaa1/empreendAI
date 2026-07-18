import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const SALT_ROUNDS = 10;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  business: {
    id: string;
    name: string;
  };
}

interface UserWithBusiness {
  id: string;
  email: string;
  name: string;
  business: { id: string; name: string } | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<SafeUser> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('E-mail já cadastrado');
    }

    const hashedPassword = await bcrypt.hash(dto.password, SALT_ROUNDS);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword,
        name: dto.name,
        business: {
          create: { name: dto.businessName },
        },
      },
      include: { business: true },
    });

    return this.toSafeUser(user);
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { business: true },
    });
    if (!user) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.password);
    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (!user.business) {
      throw new InternalServerErrorException('Usuário sem negócio associado');
    }

    return this.buildTokens(user.id, user.email, user.business.id);
  }

  async getSafeUserById(userId: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { business: true },
    });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }
    return this.toSafeUser(user);
  }

  private buildTokens(
    userId: string,
    email: string,
    businessId: string,
  ): AuthTokens {
    const payload = { sub: userId, email, businessId };
    return {
      accessToken: this.jwtService.sign(payload, {
        expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
      }),
      // refreshToken: reservado para Fase 1 — endpoint /auth/refresh não implementado
      refreshToken: this.jwtService.sign(payload, {
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
      }),
    };
  }

  private toSafeUser(user: UserWithBusiness): SafeUser {
    if (!user.business) {
      throw new InternalServerErrorException('Usuário sem negócio associado');
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      business: { id: user.business.id, name: user.business.name },
    };
  }
}
