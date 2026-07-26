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
  private model?: ChatGoogleGenerativeAI;

  constructor(private readonly configService: ConfigService) {}

  // Lazy: GeminiLlmProvider é um provider comum do AgentModule (não só uma
  // dependência interna da factory de LLM_PROVIDER), então o Nest sempre o
  // instancia — inclusive em testes que sobrescrevem LLM_PROVIDER por um
  // fake e nunca chamam getModel(). Resolver a API key no construtor
  // quebraria a AppModule inteira em qualquer ambiente sem GEMINI_API_KEY
  // (CI, por design, não tem uma chave real).
  getModel(): BaseChatModel {
    this.model ??= new ChatGoogleGenerativeAI({
      apiKey: this.configService.getOrThrow<string>('GEMINI_API_KEY'),
      model: this.configService.get<string>('GEMINI_MODEL') ?? DEFAULT_MODEL,
      temperature: TEMPERATURE,
    });
    return this.model;
  }
}
