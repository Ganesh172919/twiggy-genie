import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { z } from 'zod';
import { startGenieTurn } from '@/lib/agent/genie';
import { ModelConfigError } from '@/lib/agent/model';
import { getDb } from '@/lib/db/client';
import { clientIp, crossSiteWrite, errorResponse, json, rateLimit, readJson, resolvePrincipal } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const ChatBody = z.object({
  id: z.string().max(100).optional(),
  messages: z.array(z.unknown()).min(1).max(80),
});

/** A one-off assistant message, used when Genie cannot run (e.g. no LLM key configured). */
function assistantNotice(text: string): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: 'text-start', id: 'notice' });
      writer.write({ type: 'text-delta', id: 'notice', delta: text });
      writer.write({ type: 'text-end', id: 'notice' });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[chat] stream error:', error instanceof Error ? error.name : 'unknown');
  if (/rate.limit|quota|429|exhausted/i.test(message)) return 'The AI provider is rate-limiting Genie right now. Please try again in a minute.';
  return 'Genie hit a problem talking to the AI model. Please try again.';
}

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const principal = await resolvePrincipal(request, db);
    if (!principal) return json({ error: { code: 'UNAUTHORIZED', message: 'Log in to chat with Genie.' } }, 401);
    if (principal.via === 'session' && crossSiteWrite(request)) {
      return json({ error: { code: 'FORBIDDEN', message: 'Cross-site request blocked.' } }, 403);
    }
    rateLimit(`chat:${principal.userId}`, 30, 60_000);
    rateLimit(`chat-ip:${clientIp(request)}`, 60, 60_000);

    const body = ChatBody.parse(await readJson(request, 2 * 1024 * 1024));
    const validated = await safeValidateUIMessages({ messages: body.messages });
    if (!validated.success) {
      return json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid chat messages.' } }, 400);
    }
    const uiMessages = validated.data as UIMessage[];
    const modelMessages = await convertToModelMessages(uiMessages);

    let turn;
    try {
      turn = await startGenieTurn({ userId: principal.userId, messages: modelMessages, abortSignal: request.signal });
    } catch (error) {
      if (error instanceof ModelConfigError) {
        return assistantNotice(
          `Genie is not configured on this deployment yet (${error.message}). The Twiggy MCP server at /mcp still works.`,
        );
      }
      throw error;
    }

    const stream = toUIMessageStream({
      stream: turn.result.stream,
      originalMessages: uiMessages,
      onError: friendlyError,
      onEnd: () => turn.close(),
    });
    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    return errorResponse(error);
  }
}
