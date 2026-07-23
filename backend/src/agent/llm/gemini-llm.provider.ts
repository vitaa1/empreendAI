import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { LLMProvider } from './llm-provider.interface';

// Alias "latest" em vez de uma versão fixa: modelos versionados do Gemini
// são descontinuados periodicamente (ex.: gemini-2.5-flash parou de aceitar
// novos usuários), e o alias sempre aponta para o flash atual.
const DEFAULT_MODEL = 'gemini-flash-latest';
// Determinístico: o agente decide qual tool chamar, não deve "criar" respostas.
const TEMPERATURE = 0;

@Injectable()
export class GeminiLlmProvider implements LLMProvider {
  private readonly model: ChatGoogleGenerativeAI;

  constructor(configService: ConfigService) {
    this.model = new ChatGoogleGenerativeAI({
      apiKey: configService.getOrThrow<string>('GEMINI_API_KEY'),
      model: configService.get<string>('GEMINI_MODEL') ?? DEFAULT_MODEL,
      temperature: TEMPERATURE,
    });
  }

  getModel(): BaseChatModel {
    return this.model;
  }
}
