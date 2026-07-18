import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { SignOptions } from 'jsonwebtoken';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      // registerAsync com ConfigService (em vez de ler process.env direto
      // no @Module()) evita uma corrida: o objeto passado a JwtModule.register
      // é avaliado na importação estática do arquivo, antes do
      // ConfigModule.forRoot() carregar o .env — o secret assinado podia
      // divergir do secret usado por JwtStrategy (lido no construtor, depois
      // do .env já carregado), quebrando a validação do token com 401.
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        // Cast necessário: `signOptions` é tipado como `jsonwebtoken.SignOptions`
        // diretamente (não `JwtSignOptions`), então o augmentation em
        // `src/types/jwt.d.ts` não alcança este campo — mesma causa raiz
        // (StringValue vs. string), workaround pontual aqui.
        signOptions: {
          expiresIn: configService.get<string>(
            'JWT_EXPIRES_IN',
            '15m',
          ) as SignOptions['expiresIn'],
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
})
export class AuthModule {}
