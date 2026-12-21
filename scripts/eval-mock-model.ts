import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';

/**
 * A deliberately naive "agent" for `npm run eval -- --mock`: it searches with the user's raw text,
 * adds the first dish it sees, previews, and places the order when the user says yes. It never
 * asks questions and ignores price limits. Its only purpose is to test the eval harness without
 * an LLM; it also shows that the server's guardrails hold even for a careless agent.
 */
export function greedyMockModel() {
  return new MockLanguageModelV4({
    doStream: async (options: LanguageModelV4CallOptions) => {
      const prompt = options.prompt;
      let lastUserIndex = -1;
      prompt.forEach((m, i) => {
        if (m.role === 'user') lastUserIndex = i;
      });
      const lastUser = prompt[lastUserIndex];
      const userText =
        lastUser?.role === 'user' ? lastUser.content.map((p) => (p.type === 'text' ? p.text : '')).join(' ') : '';
      const results = (from: number) =>
        prompt.slice(from).flatMap((m) =>
          m.role === 'tool'
            ? m.content.flatMap((p) => (p.type === 'tool-result' && p.output.type === 'json' ? [{ tool: p.toolName, value: p.output.value as any }] : []))
            : [],
        );
      const thisTurn = results(lastUserIndex);
      const everything = results(0);
      const last = thisTurn[thisTurn.length - 1];

      const call = (toolName: string, input: unknown): LanguageModelV4StreamPart[] => [
        { type: 'tool-call', toolCallId: `mock_${Math.random().toString(36).slice(2)}`, toolName, input: JSON.stringify(input) },
        finish('tool-calls'),
      ];
      const say = (text: string): LanguageModelV4StreamPart[] => [
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: text },
        { type: 'text-end', id: 't' },
        finish('stop'),
      ];

      let parts: LanguageModelV4StreamPart[];
      const preview = [...everything].reverse().find((r) => r.tool === 'preview_order' && r.value?.confirmation_id)?.value;
      const ack = [...everything].reverse().find((r) => r.tool === 'place_order' && r.value?.high_value_ack_code)?.value;
      if (/^yes/i.test(userText ?? '') && preview && !thisTurn.some((r) => r.tool === 'place_order')) {
        parts = call('place_order', {
          confirmation_id: preview.confirmation_id,
          ...(ack ? { high_value_ack_code: ack.high_value_ack_code } : {}),
        });
      } else if (!last) {
        parts = call('search_restaurants', { query: userText });
      } else if (last.tool === 'search_restaurants') {
        const dish = last.value?.results?.[0]?.top_dishes?.[0];
        parts = dish ? call('add_to_cart', { dish_id: dish.dish_id }) : say('Sorry, I could not find anything safe for you. Can you try something else?');
      } else if (last.tool === 'add_to_cart') {
        parts = call('preview_order', {});
      } else if (last.tool === 'preview_order') {
        parts = say(`Your order comes to ₹${last.value?.total}. Shall I place it?`);
      } else if (last.tool === 'place_order' && last.value?.status === 'reconfirmation_required') {
        parts = say(`That is ₹${last.value.total}, above ₹2,000. Please confirm once more?`);
      } else {
        parts = say(last.value?.error ? `Sorry, ${last.value.error.message}` : 'Done! Your order is placed.');
      }
      return { stream: convertArrayToReadableStream<LanguageModelV4StreamPart>([{ type: 'stream-start', warnings: [] }, ...parts]) };
    },
  });
}

function finish(reason: 'tool-calls' | 'stop'): LanguageModelV4StreamPart {
  return {
    type: 'finish',
    finishReason: { unified: reason, raw: reason },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
  };
}
