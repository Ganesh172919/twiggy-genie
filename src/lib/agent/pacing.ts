import { wrapLanguageModel } from 'ai';
import type { LanguageModelV4 } from '@ai-sdk/provider';
import { env } from '../env';

declare global { var __twiggyNextModelSlot: number | undefined; }

/** Respect the configured free-tier request rate. Per process, not a distributed quota store. */
export async function waitForModelSlot(intervalMs: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (!intervalMs) return;
  const now = Date.now();
  const slot = Math.max(now, globalThis.__twiggyNextModelSlot ?? 0);
  globalThis.__twiggyNextModelSlot = slot + intervalMs;
  if (slot <= now) return;
  await new Promise<void>((resolve, reject) => {
    const finish = () => { signal?.removeEventListener('abort', abort); resolve(); };
    const timer = setTimeout(finish, slot - now);
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(signal?.reason ?? new Error('Aborted')); };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}

export function pacedGoogleModel(model: LanguageModelV4): LanguageModelV4 {
  return wrapLanguageModel({ model, middleware: {
    wrapGenerate: async ({ doGenerate, params }) => { await waitForModelSlot(env.genieModelIntervalMs(), params.abortSignal); return doGenerate(); },
    wrapStream: async ({ doStream, params }) => { await waitForModelSlot(env.genieModelIntervalMs(), params.abortSignal); return doStream(); },
  } });
}
