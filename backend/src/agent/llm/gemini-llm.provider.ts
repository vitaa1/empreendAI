import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { LLMProvider } from './llm-provider.interface';

const DEFAULT_MODEL = 'gemini-2.5-flash';

@Injectable()
export class GeminiLlmProvider implements LLMProvider {
  private readonly model: ChatGoogleGenerativeAI;

  constructor(configService: ConfigService) {
    this.model = new ChatGoogleGenerativeAI({
      apiKey: configService.getOrThrow<string>('GEMINI_API_KEY'),
      model: configService.get<string>('GEMINI_MODEL') ?? DEFAULT_MODEL,
      temperature: 0,
    });
  }

  getModel(): BaseChatModel {
    return this.model;
  }
}
