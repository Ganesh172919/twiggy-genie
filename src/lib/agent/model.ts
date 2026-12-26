import { createGoogle } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { env } from '../env';
import { pacedGoogleModel } from './pacing';

export class ModelConfigError extends Error {}

export interface ModelChoice {
  model: LanguageModel;
  /** e.g. "google:gemini-3.5-flash-lite" */
  spec: string;
  provider: string;
  modelId: string;
}

/** GENIE_MODEL="<provider>:<model id>". Any tool-calling model works. */
export function resolveModel(spec: string = env.genieModel()): ModelChoice {
  const separator = spec.indexOf(':');
  if (separator < 1) throw new ModelConfigError(`GENIE_MODEL must look like "google:gemini-3.5-flash-lite", got "${spec}"`);
  const provider = spec.slice(0, separator);
  const modelId = spec.slice(separator + 1);
  const need = (value: string | undefined, name: string) => {
    if (!value) throw new ModelConfigError(`set ${name} to use ${spec}`);
    return value;
  };

  switch (provider) {
    case 'google': {
      const apiKey = need(
        process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY,
        'GOOGLE_GENERATIVE_AI_API_KEY',
      );
      return { model: pacedGoogleModel(createGoogle({ apiKey })(modelId)), spec, provider, modelId };
    }
    case 'groq':
      return { model: createGroq({ apiKey: need(process.env.GROQ_API_KEY, 'GROQ_API_KEY') })(modelId), spec, provider, modelId };
    case 'openrouter': {
      const openrouter = createOpenAICompatible({
        name: 'openrouter',
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: need(process.env.OPENROUTER_API_KEY, 'OPENROUTER_API_KEY'),
      });
      return { model: openrouter(modelId), spec, provider, modelId };
    }
    case 'openai-compatible': {
      const custom = createOpenAICompatible({
        name: 'custom',
        baseURL: need(process.env.LLM_BASE_URL, 'LLM_BASE_URL'),
        apiKey: need(process.env.LLM_API_KEY, 'LLM_API_KEY'),
      });
      return { model: custom(modelId), spec, provider, modelId };
    }
    default:
      throw new ModelConfigError(`Unknown provider "${provider}" in GENIE_MODEL.`);
  }
}

export function isModelConfigured(): boolean {
  try {
    resolveModel();
    return true;
  } catch {
    return false;
  }
}
