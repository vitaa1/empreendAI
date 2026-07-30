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
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const SALT_ROUNDS = 10;
const ACCESS_TOKEN_TYPE = 'access';
const REFRESH_TOKEN_TYPE = 'refresh';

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

// Comparação em tempo constante: dois hashes SHA-256 têm sempre o mesmo
// tamanho (64 hex), então o guard de tamanho abaixo nunca vaza informação
// por timing na prática — é só defesa contra um valor corrompido no banco.
function hashesMatch(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}
// Mensagem única para todo motivo de refresh inválido (JWT malformado,
// secret errado, tipo errado, sessão ausente, reuso detectado) — o cliente
// não precisa (nem deve) distinguir a causa, só sabe que precisa logar de novo.
const INVALID_REFRESH_MESSAGE = 'Sessão expirada';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResult extends AuthTokens {
  user: SafeUser;
}

interface RefreshTokenPayload {
  sub: string;
  email: string;
  businessId: string;
  type: typeof REFRESH_TOKEN_TYPE;
  jti: string;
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

  async login(dto: LoginDto): Promise<LoginResult> {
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
    // O controller extrai refreshToken pro cookie httpOnly e nunca o repassa
    // no corpo — user vem daqui (já carregado com business) para o
    // frontend não precisar de uma segunda ida a /auth/me só para saber
    // quem logou.
    return { ...tokens, user: this.toSafeUser(user) };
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
    if (payload.type !== REFRESH_TOKEN_TYPE) {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { business: true },
    });
    if (!user || !user.business || !user.refreshTokenHash) {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const currentHash = hashRefreshToken(refreshToken);
    if (!hashesMatch(currentHash, user.refreshTokenHash)) {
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
    // Escrita condicionada ao hash lido acima (não um update incondicional):
    // fecha a corrida entre duas requisições concorrentes apresentando o
    // MESMO refresh token válido. Se outra já rotacionou entre a leitura e
    // esta escrita, affected é 0 — só esta requisição perde (a sessão da
    // vencedora continua válida, sem ser derrubada por engano).
    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, refreshTokenHash: currentHash },
      data: { refreshTokenHash: hashRefreshToken(tokens.refreshToken) },
    });
    if (count === 0) {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }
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
      // type:'access' — mesma defesa em profundidade do lado do refresh
      // (JwtStrategy rejeita qualquer coisa que não seja 'access'): mesmo
      // que JWT_SECRET e JWT_REFRESH_SECRET algum dia coincidam por erro de
      // configuração, um refresh token não passa a autenticar como access.
      accessToken: this.jwtService.sign(
        { ...payload, type: ACCESS_TOKEN_TYPE },
        { expiresIn: this.configService.get<string>('JWT_EXPIRES_IN', '15m') },
      ),
      // jti garante que dois refresh tokens nunca colidam, mesmo emitidos
      // no mesmo segundo (iat tem granularidade de segundo) — sem isso, uma
      // rotação disparada logo após o login poderia gerar bytes idênticos
      // ao token anterior, tornando "antigo" e "novo" indistinguíveis.
      refreshToken: this.jwtService.sign(
        { ...payload, type: REFRESH_TOKEN_TYPE, jti: randomUUID() },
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
