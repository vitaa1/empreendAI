import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle, seconds } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import ms from 'ms';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtPayload } from './strategies/jwt.strategy';

// Mais apertado que o default global: login é alvo clássico de
// credential stuffing/brute-force, e register vaza "e-mail já cadastrado"
// (ConflictException em auth.service.ts), o que permite enumerar contas
// por tentativa e erro sem limite dedicado. /auth/refresh entra no mesmo
// limite: exige um JWT assinado, mas ainda é superfície de força bruta.
export const AUTH_THROTTLE_LIMIT = 5;

const REFRESH_COOKIE_NAME = 'refreshToken';
// Escopado só às rotas de auth: o cookie nunca vaza para /agent/chat,
// /products etc., reduzindo a superfície de CSRF a estas 3 rotas.
const REFRESH_COOKIE_PATH = '/api/v1/auth';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: seconds(60) } })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: seconds(60) } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, refreshToken, user } =
      await this.authService.login(dto);
    this.setRefreshCookie(res, refreshToken);
    return { accessToken, user };
  }

  // Único endpoint autenticado só pelo cookie (sem Bearer nem CSRF token
  // dedicado). Isso só é seguro por ser POST: cookies sameSite:'lax' não
  // acompanham requisições cross-site de método não-seguro (POST/PUT/etc),
  // só navegação de topo (GET) — se esta rota algum dia virar GET, essa
  // proteção deixa de existir e um CSRF token vira necessário.
  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: seconds(60) } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as
      string | undefined;
    if (!refreshToken) {
      throw new UnauthorizedException('Sessão expirada');
    }
    const tokens = await this.authService.refreshTokens(refreshToken);
    this.setRefreshCookie(res, tokens.refreshToken);
    return { accessToken: tokens.accessToken };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const payload = req.user as JwtPayload;
    await this.authService.logout(payload.sub);
    res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: Request) {
    const payload = req.user as JwtPayload;
    return this.authService.getSafeUserById(payload.sub);
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      secure: process.env.NODE_ENV === 'production',
      maxAge: ms(
        this.configService.get<string>(
          'JWT_REFRESH_EXPIRES_IN',
          '7d',
        ) as ms.StringValue,
      ),
    });
  }
}
