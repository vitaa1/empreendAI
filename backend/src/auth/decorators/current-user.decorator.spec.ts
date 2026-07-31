import { ExecutionContext } from '@nestjs/common';
import { getCurrentUserFromContext } from './current-user.decorator';
import { JwtPayload } from '../strategies/jwt.strategy';

describe('getCurrentUserFromContext', () => {
  const buildContext = (user: JwtPayload): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  it('extrai o payload do JWT colocado em request.user pela JwtStrategy', () => {
    const payload: JwtPayload = {
      sub: 'user-1',
      email: 'demo@empreendai.com',
      businessId: 'biz-1',
      type: 'access',
    };

    const result = getCurrentUserFromContext(buildContext(payload));

    expect(result).toEqual(payload);
  });
});
