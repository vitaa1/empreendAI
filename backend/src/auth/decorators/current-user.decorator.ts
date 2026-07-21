import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { JwtPayload } from '../strategies/jwt.strategy';

export const getCurrentUserFromContext = (ctx: ExecutionContext): JwtPayload =>
  ctx.switchToHttp().getRequest<Request>().user as JwtPayload;

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => getCurrentUserFromContext(ctx),
);
