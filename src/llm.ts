import { createAnthropic } from '@ai-sdk/anthropic';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel, LanguageModelUsage } from 'ai';

export function modelId(env = process.env): string {
  const provider = env.LLM_PROVIDER ?? 'deepseek';
  if (env.LLM_MODEL) return env.LLM_MODEL;
  if (provider === 'deepseek') return 'deepseek-flash';
  throw new Error(`LLM_MODEL is required when LLM_PROVIDER=${provider}`);
}

export function getModel(env = process.env): LanguageModel {
  const provider = env.LLM_PROVIDER ?? 'deepseek';
  const id = modelId(env);
  switch (provider) {
    case 'deepseek':
      return createDeepSeek()(id);
    case 'openai':
      return createOpenAI()(id);
    case 'anthropic':
      return createAnthropic()(id);
    case 'ollama':
      return createOpenAICompatible({ name: 'ollama', baseURL: `${env.OLLAMA_URL ?? 'http://localhost:11434'}/v1` })(id);
    default:
      throw new Error(`Unknown LLM_PROVIDER: ${provider}`);
  }
}

// deepseek-flash "thinks" by default; a grounded, cited answer doesn't need it. Other providers ignore this key.
export const providerOptions = { deepseek: { thinking: { type: 'disabled' as const } } };

// USD per 1M tokens, DeepSeek list price at peak hours (off-peak is half). Checked 2026-12-17.
const PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  'deepseek-flash': { input: 0.3, cachedInput: 0.006, output: 1.2 },
  'deepseek-v4-pro': { input: 1.32, cachedInput: 0.044, output: 3.96 },
};

export function costUsd(model: string, usage: LanguageModelUsage): number | undefined {
  const p = PRICES[model];
  if (!p) return undefined;
  const input = usage.inputTokens ?? 0;
  const cached = usage.inputTokenDetails?.cacheReadTokens ?? 0;
  return ((input - cached) * p.input + cached * p.cachedInput + (usage.outputTokens ?? 0) * p.output) / 1e6;
}
