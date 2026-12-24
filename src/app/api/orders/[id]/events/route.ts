import { loadUserContext } from '@/lib/commerce/context';
import { trackOrder } from '@/lib/commerce/orders';
import { getDb } from '@/lib/db/client';
import { errorResponse, json, resolvePrincipal } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const POLL_MS = 2_000;
// Serverless functions have a time limit, so each stream ends after ~50s and the
// browser's EventSource reconnects automatically (we send `retry: 1000`).
const STREAM_MS = 50_000;

/** Server-Sent Events: pushes the order's status into the chat as the simulator advances it (G3). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const db = await getDb();
    const principal = await resolvePrincipal(request, db);
    if (!principal) return json({ error: { code: 'UNAUTHORIZED', message: 'Log in first.' } }, 401);
    const user = await loadUserContext(db, principal.userId);
    const { id } = await params;
    const first = await trackOrder(db, user, id); // 404s for other users' orders

    const encoder = new TextEncoder();
    let stopped = false;
    let wake: (() => void) | undefined;
    const onAbort = () => wake?.();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        request.signal.addEventListener('abort', onAbort, { once: true });
        let last = '';
        const startedAt = Date.now();
        const send = (event: string, data: unknown) =>
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        controller.enqueue(encoder.encode('retry: 1000\n\n'));
        let view = first;
        try {
          while (!stopped && !request.signal.aborted) {
            const key = `${view.status}:${view.minutes_remaining}`;
            if (key !== last) {
              send('order', view);
              last = key;
            }
            if (view.status === 'DELIVERED' || view.status === 'CANCELLED') {
              send('done', { order_id: view.order_id, status: view.status });
              break;
            }
            if (Date.now() - startedAt > STREAM_MS) break;
            await new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, POLL_MS);
              wake = () => {
                clearTimeout(timer);
                resolve();
              };
            });
            wake = undefined;
            if (stopped || request.signal.aborted) break;
            view = await trackOrder(db, user, id);
          }
        } catch (error) {
          if (!stopped && !request.signal.aborted) console.error('[order-events]', error);
        } finally {
          request.signal.removeEventListener('abort', onAbort);
          if (!stopped) {
            stopped = true;
            controller.close();
          }
        }
      },
      cancel() {
        stopped = true;
        wake?.();
      },
    });

    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
