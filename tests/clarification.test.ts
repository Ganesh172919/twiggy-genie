import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialClarification } from '@/lib/agent/clarification';
import { startGenieTurn } from '@/lib/agent/genie';
import { evalToken } from './helpers';

const context = { initialTurn: true, emptyCart: true, now: new Date('2026-12-26T02:00:00Z') };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('first-turn clarification policy', () => {
  it('asks one question for common vague requests and unresolved references', () => {
    for (const text of ['Something nice.', "I'm hungry", 'Please suggest me something tasty', 'Feed me!', 'Make it two', 'same again']) {
      const question = initialClarification(text, context)!;
      expect(question).toBeTruthy(); expect(question.match(/\?/g)).toHaveLength(1);
    }
    expect(initialClarification('Anything good?', context)).toContain('breakfast');
  });
  it('leaves specific food, cravings, safety restrictions and meal requests to the LLM', () => {
    for (const text of ['Something spicy', 'A light Jain lunch', 'Prawn curry', 'Something nice without peanuts', 'Dosa please', 'Kuch teekha chahiye']) {
      expect(initialClarification(text, context)).toBeNull();
    }
  });
  it('does not intercept later edits or a cart that already identifies a dish', () => {
    expect(initialClarification('make it two', { ...context, initialTurn: false })).toBeNull();
    expect(initialClarification('make it two', { ...context, emptyCart: false })).toBeNull();
  });
  it('streams the policy through the real Genie path with zero provider calls and no cart actions', async () => {
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'unit-test-placeholder');
    const fetchSpy = vi.fn(() => Promise.reject(new Error('Network disabled in test')));
    vi.stubGlobal('fetch', fetchSpy);
    const { profile } = await evalToken({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'] });
    const turn = await startGenieTurn({ userId: profile.user_id, messages: [{ role: 'user', content: 'Something nice.' }], now: context.now });
    try {
      await turn.result.consumeStream();
      expect(turn.modelSpec).toBe('policy:clarification');
      const text = (await turn.result.steps).map((s) => s.text).join('');
      expect(text.match(/\?/g)).toHaveLength(1);
      expect(turn.trace).toHaveLength(0); expect(turn.errors).toHaveLength(0);
      expect((await turn.result.usage).inputTokens).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally { await turn.close(); }
  });
});
