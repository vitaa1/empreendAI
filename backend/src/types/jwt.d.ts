import type { JwtSignOptions } from '@nestjs/jwt';

// `process.env.JWT_EXPIRES_IN`/`JWT_REFRESH_EXPIRES_IN` chegam como `string`
// simples (ex.: "15m"), mas `JwtSignOptions.expiresIn` (herdado de
// jsonwebtoken) é tipado como o `StringValue` (template literal) da lib
// `ms`. Alargamos aqui para `string | number` para não precisar validar o
// formato em tempo de compilação — a lib `jsonwebtoken` já valida em
// runtime e lança erro se o formato for inválido.
//
// Este augmentation cobre `JwtService.sign()` (usado em
// `auth.service.ts`). `JwtModule.register()`'s `signOptions` é tipado
// diretamente como `jsonwebtoken.SignOptions` (não `JwtSignOptions`), então
// precisa de um cast pontual separado em `auth.module.ts` — ver comentário
// lá.
declare module '@nestjs/jwt' {
  interface JwtSignOptions {
    expiresIn?: string | number;
  }
}
