import type { LanguageModelV4, LanguageModelV4StreamPart, LanguageModelV4Usage } from '@ai-sdk/provider';
import { mealPeriod } from '../domain/format';

/** A conservative first-turn policy, not a general intent classifier. Specific cravings go to the LLM. */
export function initialClarification(text: string, context: { initialTurn: boolean; emptyCart: boolean; now: Date }): string | null {
  if (!context.initialTurn || !context.emptyCart) return null;
  const words = text.toLowerCase().replace(/[’']/g, '').replace(/[.!?,]/g, ' ').replace(/\s+/g, ' ').trim();
  const reference = /^(?:please )?(?:make it (?:two|three|four|five|\d+)|one more|same again|that one)(?: please)?$/;
  if (reference.test(words)) return 'Which dish or previous order would you like me to use?';
  const vagueFood = /^(?:please )?(?:(?:(?:get|give|order|suggest|recommend|find)(?: me)?|i want|id like|i would like) )?(?:something|anything) (?:nice|good|tasty|delicious|to eat)(?: please)?$/;
  const hunger = /^(?:please )?(?:im hungry|i am hungry|hungry|feed me)(?: please)?$/;
  if (!vagueFood.test(words) && !hunger.test(words)) return null;
  const questions: Record<ReturnType<typeof mealPeriod>, string> = {
    breakfast: 'Would you prefer a South Indian breakfast, a North Indian breakfast, or something sweet?',
    lunch: 'Would you prefer a rice meal, a light salad, or an Indian thali?',
    snacks: 'Would you prefer a savoury snack, a light meal, or something sweet?',
    dinner: 'Would you prefer a rice dish, a North Indian dinner, or something light?',
    'late-night': 'Would you prefer a light meal, a savoury snack, or something sweet?',
  };
  return questions[mealPeriod(context.now)];
}

/** Adapt a deterministic dialog decision to the same streaming interface. No provider request or tokens. */
export function clarificationModel(question: string): LanguageModelV4 {
  const usage: LanguageModelV4Usage = {
    inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 0, text: 0, reasoning: 0 },
  };
  const finishReason = { unified: 'stop' as const, raw: 'policy' };
  return {
    specificationVersion: 'v4', provider: 'twiggy-policy', modelId: 'clarification', supportedUrls: {},
    doGenerate: async (options) => {
      options.abortSignal?.throwIfAborted();
      return { content: [{ type: 'text', text: question }], finishReason, usage, warnings: [] };
    },
    doStream: async (options) => {
      options.abortSignal?.throwIfAborted();
      const parts: LanguageModelV4StreamPart[] = [
        { type: 'stream-start', warnings: [] },
        { type: 'response-metadata', modelId: 'twiggy-clarification-policy' },
        { type: 'text-start', id: 'clarification' },
        { type: 'text-delta', id: 'clarification', delta: question },
        { type: 'text-end', id: 'clarification' },
        { type: 'finish', finishReason, usage },
      ];
      return { stream: new ReadableStream({ start(controller) { for (const part of parts) controller.enqueue(part); controller.close(); } }) };
    },
  };
}
