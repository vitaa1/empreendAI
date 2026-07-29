import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Throttle, seconds } from '@nestjs/throttler';
// ESM-only: só como tipo (apagado na compilação), mesmo padrão do mapper.
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { AgentService } from './agent.service';
import { ConversationsService } from './conversations/conversations.service';
import { toUIMessages } from './conversations/message.mapper';
import { ChatRequestDto } from './dto/chat-request.dto';

// Mais apertado que o default global (ThrottlerModule em app.module.ts):
// cada chamada custa uma invocação de LLM real.
export const CHAT_THROTTLE_LIMIT = 10;
// Mitigação da sondagem de UUID — o endpoint distingue 403 (existe, é de
// outro negócio) de 404 (não existe), então a única barreira contra
// varredura de ids é esta.
export const MESSAGES_THROTTLE_LIMIT = 30;

@UseGuards(JwtAuthGuard)
@Controller('agent')
export class AgentController {
  constructor(
    private readonly agentService: AgentService,
    private readonly conversationsService: ConversationsService,
  ) {}

  // Hidrata o chat depois de um F5: sem isso, o backend lembraria da
  // conversa e a tela voltaria em branco, com o assistente citando algo
  // invisível. ParseUUIDPipe é coerente com o @IsUUID('4') do
  // ChatRequestDto — o mesmo id, validado do mesmo jeito nas duas rotas.
  @Throttle({ default: { limit: MESSAGES_THROTTLE_LIMIT, ttl: seconds(60) } })
  @Get('conversations/:id/messages')
  async getConversationMessages(
    @CurrentUser() user: JwtPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<UIMessage[]> {
    const messages = await this.conversationsService.getMessages(
      user.businessId,
      id,
    );
    return toUIMessages(messages);
  }

  @Throttle({ default: { limit: CHAT_THROTTLE_LIMIT, ttl: seconds(60) } })
  @Post('chat')
  async chat(
    @CurrentUser() user: JwtPayload,
    @Body() body: ChatRequestDto,
    @Res() res: Response,
  ): Promise<void> {
    const { pipeUIMessageStreamToResponse } = await import('ai');
    const stream = await this.agentService.streamChat(
      user.businessId,
      body.id,
      body.messages,
    );
    await pipeUIMessageStreamToResponse({ response: res, stream });
  }
}
