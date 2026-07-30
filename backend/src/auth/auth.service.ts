import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const SALT_ROUNDS = 10;

// bcrypt existe para desacelerar força bruta em segredos de BAIXA entropia
// (senhas memorizáveis por humano) — e por isso trunca a entrada em 72
// bytes (limite do Blowfish). Um refresh token JWT já é um segredo de alta
// entropia (assinado por HMAC); usar bcrypt aqui truncaria o JWT e faria
// QUALQUER refresh token do mesmo usuário bater com o hash de qualquer
// outro, porque sub/email/businessId — idênticos entre tokens do mesmo
// usuário — ficam todos dentro dos 72 bytes iniciais. Achado e confirmado
// empiricamente em 30/07/2026 (bcrypt.compare aceitava tokens com o mesmo
// prefixo de 72 bytes mesmo com sufixos diferentes), o que quebraria por
// completo a rotação e a detecção de reuso. SHA-256 processa a string
// inteira, sem truncar — a ferramenta certa para hashear um segredo que já
// é aleatório.
function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
// Mensagem única para todo motivo de refresh inválido (JWT malformado,
// secret errado, tipo errado, sessão ausente, reuso detectado) — o cliente
// não precisa (nem deve) distinguir a causa, só sabe que precisa logar de novo.
const INVALID_REFRESH_MESSAGE = 'Sessão expirada';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface RefreshTokenPayload {
  sub: string;
  email: string;
  businessId: string;
  type: 'refresh';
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
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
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

    const tokens = this.buildTokens(user.id, user.email, user.business.id);
    await this.persistRefreshToken(user.id, tokens.refreshToken);
    return tokens;
  }

  // Rotação: um refresh token só pode ser usado uma vez. O hash salvo é
  // sempre o do último token emitido — se o que chegou aqui não bate com
  // ele, é porque já foi rotacionado antes (reuso de um token roubado ou de
  // uma aba antiga). Nesse caso a sessão inteira é invalidada: tanto quem
  // está reapresentando o token quanto o dono legítimo caem pro login na
  // próxima tentativa — é sessão única (ver ARCHITECTURE.md), não há como
  // distinguir os dois nem faria sentido tentar.
  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    let payload: RefreshTokenPayload;
    try {
      payload = this.jwtService.verify<RefreshTokenPayload>(refreshToken, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { business: true },
    });
    if (!user || !user.business || !user.refreshTokenHash) {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const matches = hashRefreshToken(refreshToken) === user.refreshTokenHash;
    if (!matches) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { refreshTokenHash: null },
      });
      this.logger.warn(
        JSON.stringify({ evento: 'reuso_refresh_detectado', userId: user.id }),
      );
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const tokens = this.buildTokens(user.id, user.email, user.business.id);
    await this.persistRefreshToken(user.id, tokens.refreshToken);
    return tokens;
  }

  async logout(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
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
        expiresIn: this.configService.get<string>('JWT_EXPIRES_IN', '15m'),
      }),
      // jti garante que dois refresh tokens nunca colidam, mesmo emitidos
      // no mesmo segundo (iat tem granularidade de segundo) — sem isso, uma
      // rotação disparada logo após o login poderia gerar bytes idênticos
      // ao token anterior, tornando "antigo" e "novo" indistinguíveis.
      refreshToken: this.jwtService.sign(
        { ...payload, type: 'refresh', jti: randomUUID() },
        {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
          expiresIn: this.configService.get<string>(
            'JWT_REFRESH_EXPIRES_IN',
            '7d',
          ),
        },
      ),
    };
  }

  private async persistRefreshToken(
    userId: string,
    refreshToken: string,
  ): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: hashRefreshToken(refreshToken) },
    });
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
