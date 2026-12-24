'use client';

import { useEffect, useState } from 'react';
import type { OrderView } from '@/lib/commerce/views';
import { api, errorMessage, jsonBody } from '@/lib/client-api';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** Live order tracking pushed into the chat over Server-Sent Events (G3). */
export function OrderTracker({ initial, onChange }: { initial: OrderView; onChange?: (order: OrderView) => void }) {
  const [order, setOrder] = useState<OrderView>(initial);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string>();
  const done = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  useEffect(() => {
    if (done) return;
    const source = new EventSource(`/api/orders/${encodeURIComponent(order.order_id)}/events`);
    source.addEventListener('order', (event) => {
      const next = JSON.parse((event as MessageEvent).data) as OrderView;
      setOrder(next);
      onChange?.(next);
    });
    source.addEventListener('done', () => source.close());
    return () => source.close();
    // Re-subscribe only when the order changes, not on every status update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.order_id, done]);

  async function cancel() {
    setCancelling(true);
    setError(undefined);
    try {
      const data = await api<OrderView>(
        `/api/orders/${encodeURIComponent(order.order_id)}/cancel`,
        jsonBody('POST', { reason: 'Cancelled by user' }),
      );
      setOrder(data);
      onChange?.(data);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="card p-4 text-sm">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-semibold">
            {order.order_id} · {order.restaurant.name}
          </div>
          <div className="text-xs text-stone-500">
            ₹{order.total.toLocaleString('en-IN')} · ETA {order.eta_minutes} min
            {order.minutes_remaining !== null && ` · ~${order.minutes_remaining} min left on the demo clock`}
          </div>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            order.status === 'CANCELLED'
              ? 'bg-stone-200 text-stone-700'
              : order.status === 'DELIVERED'
                ? 'bg-green-100 text-green-700'
                : 'bg-brand-100 text-brand-700'
          }`}
        >
          {!done && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-brand-500" />}
          {order.status_label}
        </span>
      </div>
      <ol className="mt-3 grid gap-1">
        {order.timeline.map((step) => (
          <li
            key={step.status}
            className={`flex items-center gap-2 ${step.reached ? 'text-stone-800' : 'text-stone-400'}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                step.reached ? (step.status === 'CANCELLED' ? 'bg-stone-500' : 'bg-green-500') : 'bg-stone-300'
              }`}
            />
            <span className="flex-1">{step.label}</span>
            <span className="text-xs tabular-nums">{step.reached ? time(step.at) : `~${time(step.at)}`}</span>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex items-center justify-between text-xs text-stone-400">
        <span>{order.simulation.note}</span>
        {order.can_cancel && (
          <button className="text-red-600 hover:underline" onClick={cancel} disabled={cancelling}>
            {cancelling ? 'Cancelling…' : 'Cancel order'}
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
