import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { SignOptions } from 'jsonwebtoken';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET ?? 'dev-secret',
      // Cast necessário: `signOptions` é tipado como `jsonwebtoken.SignOptions`
      // diretamente (não `JwtSignOptions`), então o augmentation em
      // `src/types/jwt.d.ts` não alcança este campo — mesma causa raiz
      // (StringValue vs. string), workaround pontual aqui.
      signOptions: {
        expiresIn: (process.env.JWT_EXPIRES_IN ??
          '15m') as SignOptions['expiresIn'],
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
})
export class AuthModule {}
