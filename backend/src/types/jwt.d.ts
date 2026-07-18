import type { JwtSignOptions } from '@nestjs/jwt';

declare module '@nestjs/jwt' {
  interface JwtSignOptions {
    expiresIn?: string | number;
  }
}
