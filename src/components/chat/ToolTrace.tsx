'use client';

import { useState } from 'react';

export interface ToolPart {
  type: 'dynamic-tool';
  toolName: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

type Json = Record<string, any>;

function errorOf(part: ToolPart): Json | undefined {
  const out = part.output as Json | undefined;
  if (part.state === 'output-error') return { message: part.errorText };
  return out && typeof out === 'object' && out.error ? out.error : undefined;
}

/** One-line, human summary of a tool call for the trace. */
function summarize(part: ToolPart): string {
  const input = (part.input ?? {}) as Json;
  const out = (part.output ?? {}) as Json;
  const error = errorOf(part);
  if (error) return error.blocked_by ? `blocked by Genie: ${error.code}` : `${error.code ?? 'error'}: ${error.message ?? ''}`;
  if (part.state !== 'output-available') return 'running…';
  switch (part.toolName) {
    case 'search_restaurants': {
      const filters = [
        input.query && `"${input.query}"`,
        input.cuisine,
        input.diet,
        input.max_price && `≤ ₹${input.max_price}`,
        input.max_eta_minutes && `≤ ${input.max_eta_minutes} min`,
        input.min_spice_level !== undefined && `spice ≥ ${input.min_spice_level}`,
        input.max_spice_level !== undefined && `spice ≤ ${input.max_spice_level}`,
      ]
        .filter(Boolean)
        .join(', ');
      return `${out.results?.length ?? 0} restaurants${filters ? ` for ${filters}` : ''}`;
    }
    case 'get_menu':
      return `${out.restaurant?.name}: ${out.dishes?.length ?? 0} safe dishes${out.hidden_dish_count ? `, ${out.hidden_dish_count} hidden` : ''}`;
    case 'add_to_cart':
      return `added ${out.added?.quantity_added} × ${out.added?.name} · cart ₹${out.cart?.total}`;
    case 'update_cart_item':
    case 'clear_cart':
    case 'view_cart':
      return `cart: ${out.item_count ?? 0} items · ₹${out.total ?? 0}`;
    case 'preview_order':
      return `preview ₹${out.total} · ETA ${out.eta_minutes} min · id ${String(out.confirmation_id).slice(0, 10)}…`;
    case 'place_order':
      return out.status === 'placed' ? `placed ${out.order?.order_id}` : 'needs a second confirmation (above ₹2,000)';
    case 'track_order':
    case 'cancel_order':
      return `${out.order_id}: ${out.status_label}`;
    case 'get_profile':
      return `${out.profile?.city} · ${out.profile?.diet_label}`;
    default:
      return 'done';
  }
}

function TraceRow({ part }: { part: ToolPart }) {
  const [open, setOpen] = useState(false);
  const error = errorOf(part);
  const running = part.state === 'input-streaming' || part.state === 'input-available';
  const icon = running ? '⏳' : error ? (error.blocked_by ? '🛑' : '⚠️') : '✓';
  return (
    <li className="rounded-lg border border-stone-200 bg-stone-50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-2 py-1 text-left font-mono text-[11px] text-stone-600"
      >
        <span className={error ? 'text-red-600' : running ? '' : 'text-green-600'}>{icon}</span>
        <span className="font-semibold text-stone-800">{part.toolName}</span>
        <span className="truncate">{summarize(part)}</span>
        <span className="ml-auto text-stone-400">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="grid gap-1 border-t border-stone-200 p-2 font-mono text-[11px]">
          <div>
            <div className="text-stone-400">input</div>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(part.input ?? {}, null, 2)}</pre>
          </div>
          {part.state !== 'input-streaming' && part.state !== 'input-available' && (
            <div>
              <div className="text-stone-400">output</div>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">
                {part.errorText ?? JSON.stringify(part.output ?? null, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** Readable tool-call trace (G1): every MCP call Genie made, expandable to the raw input and output. */
export function ToolTrace({ parts }: { parts: ToolPart[] }) {
  if (parts.length === 0) return null;
  return <ul className="grid gap-1">{parts.map((p) => <TraceRow key={p.toolCallId} part={p} />)}</ul>;
}
