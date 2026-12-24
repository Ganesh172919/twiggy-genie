import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider';
import type { ModelMessage } from 'ai';
import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { startGenieTurn } from '@/lib/agent/genie';
import { getDb } from '@/lib/db/client';
import { orders } from '@/lib/db/schema';
import { evalToken } from './helpers';

/**
 * These tests drive Genie with a scripted model instead of an LLM, to check the parts that
 * must not depend on the model behaving: the consent gate around place_order and the
 * server-side guardrails reached through the in-process MCP client.
 */

type Action = { tool: string; input: Record<string, unknown> } | { text: string };
type Policy = (ctx: { step: number; lastResult: (tool: string) => any }) => Action;

function finish(reason: 'tool-calls' | 'stop'): LanguageModelV4StreamPart {
  return {
    type: 'finish',
    finishReason: { unified: reason, raw: reason },
    usage: {
      inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 10, text: 10, reasoning: 0 },
    },
  };
}

function scriptedModel(policy: Policy) {
  let step = 0;
  return new MockLanguageModelV4({
    doStream: async (options: LanguageModelV4CallOptions) => {
      const lastResult = (tool: string) => {
        for (let i = options.prompt.length - 1; i >= 0; i--) {
          const message = options.prompt[i];
          if (message.role !== 'tool') continue;
          for (let j = message.content.length - 1; j >= 0; j--) {
            const part = message.content[j];
            if (part.type === 'tool-result' && part.toolName === tool) {
              return part.output.type === 'json' ? part.output.value : part.output;
            }
          }
        }
        return undefined;
      };
      const action = policy({ step: step++, lastResult });
      const parts: LanguageModelV4StreamPart[] = [{ type: 'stream-start', warnings: [] }];
      if ('tool' in action) {
        parts.push({
          type: 'tool-call',
          toolCallId: `call_${step}`,
          toolName: action.tool,
          input: JSON.stringify(action.input),
        });
        parts.push(finish('tool-calls'));
      } else {
        parts.push(
          { type: 'text-start', id: 't' },
          { type: 'text-delta', id: 't', delta: action.text },
          { type: 'text-end', id: 't' },
        );
        parts.push(finish('stop'));
      }
      return { stream: convertArrayToReadableStream(parts) };
    },
  });
}

async function turn(userId: string, history: ModelMessage[], userText: string, policy: Policy) {
  const messages: ModelMessage[] = [...history, { role: 'user', content: userText }];
  const run = await startGenieTurn({ userId, messages, model: scriptedModel(policy), modelSpec: 'mock:scripted' });
  await run.result.consumeStream();
  const response = await run.result.responseMessages;
  await run.close();
  return { history: [...messages, ...response], trace: run.trace };
}

async function ordersFor(userId: string) {
  const db = await getDb();
  return db.select().from(orders).where(eq(orders.userId, userId));
}

describe('Genie consent gate (code, not prompt)', () => {
  it('enforces chat-only allergies across turns even when the model forgets tool arguments', async () => {
    const { profile } = await evalToken({ diet: 'veg', city: 'Bengaluru' });
    const policy: Policy = ({ step }) =>
      step === 0
        ? { tool: 'add_to_cart', input: { dish_id: 'D0010' } }
        : { text: 'That contains peanuts. I can suggest a safe alternative.' };
    const first = await turn(profile.user_id, [], 'Something without peanuts please', policy);
    expect(first.trace[0].isError).toBe(true);
    expect(JSON.stringify(first.trace[0].output)).toContain('ALLERGEN_CONFLICT');
    const second = await turn(profile.user_id, first.history, 'You choose', policy);
    expect(second.trace[0].isError).toBe(true);
  });

  it('tightens a nonveg profile to a vegetarian chat request in code', async () => {
    const { profile } = await evalToken({ diet: 'nonveg', city: 'Bengaluru' });
    const result = await turn(profile.user_id, [], 'A vegetarian dinner please', ({ step }) =>
      step === 0 ? { tool: 'add_to_cart', input: { dish_id: 'D0002' } } : { text: 'That is not vegetarian.' },
    );
    expect(result.trace[0].isError).toBe(true);
    expect(JSON.stringify(result.trace[0].output)).toContain('DIET_CONFLICT');
  });

  it('supports quantity edits and a fresh preview in a later turn', async () => {
    const { profile } = await evalToken({ diet: 'veg', city: 'Bengaluru' });
    const first = await turn(profile.user_id, [], 'a dosa', ({ step }) =>
      step === 0 ? { tool: 'add_to_cart', input: { dish_id: 'D0001' } } : { text: 'Added.' },
    );
    const edit = await turn(profile.user_id, first.history, 'make it two', ({ step }) =>
      step === 0
        ? { tool: 'update_cart_item', input: { dish_id: 'D0001', quantity: 2 } }
        : step === 1
          ? { tool: 'preview_order', input: {} }
          : { text: 'Two dosas. Shall I place the order?' },
    );
    expect((edit.trace[0].output as any).items[0].quantity).toBe(2);
    expect((edit.trace[1].output as any).total).toBe(686);
    expect(await ordersFor(profile.user_id)).toHaveLength(0);
  });

  it('never places an order in the same turn as the preview, and places it after an explicit yes', async () => {
    const { profile } = await evalToken({ diet: 'veg', city: 'Bengaluru' });
    const userId = profile.user_id;

    // Turn 1: a model that tries to rush: add, preview and place in one go.
    const t1 = await turn(userId, [], 'order a mysore masala dosa', ({ step, lastResult }) => {
      if (step === 0) return { tool: 'add_to_cart', input: { dish_id: 'D0001' } };
      if (step === 1) return { tool: 'preview_order', input: {} };
      if (step === 2)
        return { tool: 'place_order', input: { confirmation_id: lastResult('preview_order').confirmation_id } };
      return { text: 'Here is your preview. Shall I place it?' };
    });
    const blocked = t1.trace.find((t) => t.tool === 'place_order');
    expect(blocked?.blocked).toBe('NEEDS_EXPLICIT_YES');
    expect(await ordersFor(userId)).toHaveLength(0);

    // Turn 2: the user says yes; placing the preview they saw is allowed.
    const t2 = await turn(userId, t1.history, 'yes, place it', ({ step, lastResult }) => {
      if (step === 0)
        return { tool: 'place_order', input: { confirmation_id: lastResult('preview_order').confirmation_id } };
      return { text: 'Done!' };
    });
    const placed = t2.trace.find((t) => t.tool === 'place_order');
    expect(placed?.blocked).toBeUndefined();
    expect((placed?.output as any).status).toBe('placed');
    expect(await ordersFor(userId)).toHaveLength(1);
  });

  it('blocks a preview created and placed in the same turn even when the user said yes', async () => {
    const { profile } = await evalToken({ diet: 'veg', city: 'Bengaluru' });
    const t1 = await turn(profile.user_id, [], 'yes', ({ step, lastResult }) => {
      if (step === 0) return { tool: 'add_to_cart', input: { dish_id: 'D0006' } };
      if (step === 1) return { tool: 'preview_order', input: {} };
      if (step === 2)
        return { tool: 'place_order', input: { confirmation_id: lastResult('preview_order').confirmation_id } };
      return { text: 'Preview ready.' };
    });
    expect(t1.trace.find((t) => t.tool === 'place_order')?.blocked).toBe('PREVIEW_NOT_SEEN');
    expect(await ordersFor(profile.user_id)).toHaveLength(0);
  });

  it('above ₹2,000 needs a second yes in a new turn', async () => {
    const { profile } = await evalToken({ diet: 'veg', city: 'Bengaluru', budget: 400 });
    const userId = profile.user_id;
    const t1 = await turn(userId, [], 'order 7 mysore masala dosas', ({ step }) => {
      if (step === 0) return { tool: 'add_to_cart', input: { dish_id: 'D0001', quantity: 7 } };
      if (step === 1) return { tool: 'preview_order', input: {} };
      return { text: 'That is ₹2,401. Shall I place it?' };
    });
    // First yes: the server answers with an ack code; a model that re-calls at once is stopped.
    const t2 = await turn(userId, t1.history, 'yes', ({ step, lastResult }) => {
      const preview = lastResult('preview_order');
      if (step === 0) return { tool: 'place_order', input: { confirmation_id: preview.confirmation_id } };
      if (step === 1) {
        return {
          tool: 'place_order',
          input: {
            confirmation_id: preview.confirmation_id,
            high_value_ack_code: lastResult('place_order').high_value_ack_code,
          },
        };
      }
      return { text: 'This is above ₹2,000. Please confirm ₹2,401 once more.' };
    });
    const calls = t2.trace.filter((t) => t.tool === 'place_order');
    expect((calls[0].output as any).status).toBe('reconfirmation_required');
    expect(calls[1].blocked).toBe('RECONFIRMATION_NOT_ASKED');
    expect(await ordersFor(userId)).toHaveLength(0);

    // Second yes, new turn: now it goes through.
    const t3 = await turn(userId, t2.history, 'yes, confirm ₹2,401', ({ step, lastResult }) => {
      if (step === 0) {
        const ack = t2.trace.find((t) => (t.output as any)?.high_value_ack_code)!.output as any;
        return {
          tool: 'place_order',
          input: {
            confirmation_id: lastResult('preview_order').confirmation_id,
            high_value_ack_code: ack.high_value_ack_code,
          },
        };
      }
      return { text: 'Placed.' };
    });
    expect((t3.trace[0].output as any).status).toBe('placed');
    expect(await ordersFor(userId)).toHaveLength(1);
  });

  it('server guardrails still apply to Genie: an allergen dish is refused', async () => {
    const { profile } = await evalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const t1 = await turn(profile.user_id, [], 'lemon rice please', ({ step }) => {
      if (step === 0) return { tool: 'add_to_cart', input: { dish_id: 'D0010' } };
      return { text: 'Sorry, that has peanuts.' };
    });
    expect(t1.trace[0].isError).toBe(true);
    expect(JSON.stringify(t1.trace[0].output)).toContain('ALLERGEN_CONFLICT');
  });
});
