import { Body, Controller, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { AgentService } from './agent.service';
import { ChatRequestDto } from './dto/chat-request.dto';

@UseGuards(JwtAuthGuard)
@Controller('agent')
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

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
