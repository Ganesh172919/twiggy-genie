'use client';

import type { PreviewView } from '@/lib/commerce/views';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Cart preview shown when Genie calls preview_order. Genie places the order only after a "yes". */
export function PreviewCard({
  preview,
  active,
  onConfirm,
  onEdit,
}: {
  preview: PreviewView;
  active: boolean;
  onConfirm: () => void;
  onEdit: () => void;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between bg-brand-50 px-4 py-2">
        <span className="text-sm font-semibold text-brand-700">Order preview · {preview.restaurant.name}</span>
        <span className="text-xs text-stone-500">ETA {preview.eta_minutes} min · ~{preview.estimated_arrival_ist}</span>
      </div>
      <ul className="divide-y divide-stone-100 px-4 text-sm">
        {preview.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between py-2">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="tabular-nums">{inr(item.line_total)}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-1 border-t border-stone-100 px-4 py-2 text-sm">
        <div className="flex justify-between font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{inr(preview.total)}</span>
        </div>
        <div className="text-xs text-stone-500">Deliver to: {preview.delivery_address}</div>
        <div className="text-xs text-stone-500">{preview.payment}</div>
        {preview.over_budget && (
          <div className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">
            Above your default budget of {inr(preview.default_budget)}.
          </div>
        )}
        {preview.needs_reconfirmation && (
          <div className="rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">
            Above ₹2,000: you must confirm twice before the order is placed.
          </div>
        )}
      </div>
      {active && (
        <div className="flex gap-2 border-t border-stone-100 px-4 py-3">
          <button className="btn-primary flex-1" onClick={onConfirm}>
            Yes, place the order
          </button>
          <button className="btn-secondary" onClick={onEdit}>
            Make changes
          </button>
        </div>
      )}
    </div>
  );
}

export function ReconfirmCard({
  total,
  reasons,
  active,
  onConfirm,
}: {
  total: number;
  reasons: string[];
  active: boolean;
  onConfirm: () => void;
}) {
  return (
    <div className="card border-red-200 p-4 text-sm">
      <div className="font-semibold text-red-700">Second confirmation needed</div>
      <p className="mt-1 text-stone-600">{reasons.join(' ')} The order has not been placed yet.</p>
      {active && (
        <button className="btn-primary mt-3" onClick={onConfirm}>
          Yes, confirm {inr(total)}
        </button>
      )}
    </div>
  );
}
