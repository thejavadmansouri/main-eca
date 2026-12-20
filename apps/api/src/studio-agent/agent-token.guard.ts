import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AgentTokenService } from './agent-token.service';
import type { AuthenticatedRequest } from './studio-agent.utils';

@Injectable()
export class AgentAccessTokenGuard implements CanActivate {
  constructor(private readonly tokenService: AgentTokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return false;
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = String(req.headers?.authorization ?? '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      throw new UnauthorizedException(
        'هدر Authorization: Bearer <kardo_pat_...> ارسال نشده است.',
      );
    }
    const verified = await this.tokenService.verifyRawToken(match[1]);
    req.user = verified.user;
    req.agentToken = {
      tokenId: verified.tokenId,
      scopes: verified.scopes,
    };
    return true;
  }
}
