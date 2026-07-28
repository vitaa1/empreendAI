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
// ESM-only: só como tipo (apagado na compilação), mesmo padrão do mapper.
import type { UIMessage } from 'ai' with { 'resolution-mode': 'import' };
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { AgentService } from './agent.service';
import { ConversationsService } from './conversations/conversations.service';
import { toUIMessages } from './conversations/message.mapper';
import { ChatRequestDto } from './dto/chat-request.dto';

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
