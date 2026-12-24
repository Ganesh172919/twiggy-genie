'use client';

import { useState } from 'react';
import type { CartView } from '@/lib/commerce/views';
import { api, errorMessage, jsonBody } from '@/lib/client-api';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const VEG_DOT: Record<string, string> = { veg: 'border-green-600', egg: 'border-amber-500', nonveg: 'border-red-600' };

/** Live cart (updates whenever Genie or the user changes it). */
export function CartPanel({
  cart,
  onCartChange,
  onCheckout,
  busy,
  checkoutLabel = 'Review order with Genie',
}: {
  cart: CartView | null;
  onCartChange: (cart: CartView) => void;
  onCheckout: () => void;
  busy: boolean;
  checkoutLabel?: string;
}) {
  const [error, setError] = useState<string>();
  const [updating, setUpdating] = useState(false);

  async function setQuantity(dishId: string, quantity: number) {
    setError(undefined);
    setUpdating(true);
    try {
      onCartChange(await api<CartView>(`/api/cart/items/${dishId}`, jsonBody('PATCH', { quantity })));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setUpdating(false);
    }
  }

  if (!cart) return <div className="card p-4 text-sm text-stone-400">Loading cart…</div>;

  return (
    <div className="card flex flex-col">
      <div className="border-b border-stone-100 px-4 py-3">
        <div className="text-sm font-semibold">Your cart</div>
        <div className="text-xs text-stone-500">{cart.restaurant ? cart.restaurant.name : 'Empty'}</div>
      </div>
      {cart.items.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-stone-500">Choose a dish or ask Genie for something tasty.</p>
      ) : (
        <ul className="divide-y divide-stone-100 px-4">
          {cart.items.map((item) => (
            <li key={item.dish_id} className="flex items-center gap-2 py-2 text-sm">
              <span
                className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded-sm border-2 ${VEG_DOT[item.veg_type]}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${item.veg_type === 'veg' ? 'bg-green-600' : item.veg_type === 'egg' ? 'bg-amber-500' : 'bg-red-600'}`}
                />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate">{item.name}</div>
                <div className="text-xs text-stone-400">
                  {inr(item.unit_price)} · 🌶 {item.spice_level}/5
                  {item.allergens.length > 0 && ` · ${item.allergens.join(', ').replace(/_/g, ' ')}`}
                </div>
              </div>
              <div className="flex items-center rounded-lg border border-stone-200">
                <button
                  className="px-2 text-stone-500 disabled:opacity-40"
                  disabled={busy || updating}
                  onClick={() => setQuantity(item.dish_id, item.quantity - 1)}
                  aria-label={`Remove one ${item.name}`}
                >
                  −
                </button>
                <span className="w-5 text-center tabular-nums">{item.quantity}</span>
                <button
                  className="px-2 text-stone-500 disabled:opacity-40"
                  disabled={busy || updating || item.quantity >= 20}
                  onClick={() => setQuantity(item.dish_id, item.quantity + 1)}
                  aria-label={`Add one ${item.name}`}
                >
                  +
                </button>
              </div>
              <span className="w-16 text-right tabular-nums">{inr(item.line_total)}</span>
            </li>
          ))}
        </ul>
      )}
      {cart.items.length > 0 && (
        <div className="space-y-2 border-t border-stone-100 px-4 py-3 text-sm">
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{inr(cart.total)}</span>
          </div>
          {cart.eta_minutes !== null && (
            <div className="text-xs text-stone-500">Delivery in ~{cart.eta_minutes} min</div>
          )}
          {cart.warnings.map((w) => (
            <div key={w} className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">
              {w}
            </div>
          ))}
          <button className="btn-primary w-full" onClick={onCheckout} disabled={busy || updating}>
            {updating ? 'Updating cart…' : checkoutLabel}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="px-4 pb-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
