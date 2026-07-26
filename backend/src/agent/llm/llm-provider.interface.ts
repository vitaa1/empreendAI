import { BaseChatModel } from '@langchain/core/language_models/chat_models';

export interface LLMProvider {
  getModel(): BaseChatModel;
}

export const LLM_PROVIDER = Symbol('LLM_PROVIDER');
