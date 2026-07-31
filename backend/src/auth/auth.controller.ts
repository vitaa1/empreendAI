import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle, seconds } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtPayload } from './strategies/jwt.strategy';

// Mais apertado que o default global: login é alvo clássico de
// credential stuffing/brute-force, e register vaza "e-mail já cadastrado"
// (ConflictException em auth.service.ts), o que permite enumerar contas
// por tentativa e erro sem limite dedicado.
export const AUTH_THROTTLE_LIMIT = 5;

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: seconds(60) } })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: seconds(60) } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: Request) {
    const payload = req.user as JwtPayload;
    return this.authService.getSafeUserById(payload.sub);
  }
}
