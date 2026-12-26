import type { Client } from '@modelcontextprotocol/client';
import {
  dynamicTool,
  isStepCount,
  jsonSchema,
  streamText,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from 'ai';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { getCartView, readCartState } from '../commerce/cart';
import { CommerceError } from '../commerce/errors';
import { assertDishAllowed, effectiveConstraints } from '../commerce/guardrails';
import { normalizeAllergens } from '../domain/allergens';
import { strictestDiet, normalizeDiet } from '../domain/diet';
import { getCatalog } from '../commerce/catalog';
import { loadUserContext } from '../commerce/context';
import { getUsuals } from '../commerce/profile';
import { STATUS_LABELS } from '../commerce/orders';
import { getDb } from '../db/client';
import { orders } from '../db/schema';
import { env } from '../env';
import { connectInProcessMcp } from '../mcp/in-process-client';
import { isExplicitConfirmation } from './consent';
import { statedConstraints } from './constraints';
import { statedPriceLimit } from './limits';
import { resolveModel } from './model';
import { buildInstructions } from './prompt';
import { clarificationModel, initialClarification } from './clarification';

export interface ToolTraceEntry {
  tool: string;
  input: unknown;
  output: unknown;
  isError: boolean;
  /** Set when Genie's consent gate refused the call before it reached the server. */
  blocked?: string;
  ms: number;
}

export interface GenieTurn {
  result: ReturnType<typeof streamText>;
  modelSpec: string;
  trace: ToolTraceEntry[];
  errors: unknown[];
  close: () => Promise<void>;
}

export interface GenieTurnOptions {
  userId: string;
  messages: ModelMessage[];
  abortSignal?: AbortSignal;
  modelSpec?: string;
  /** Overrides GENIE_MODEL (tests use a scripted mock model). */
  model?: LanguageModel;
  now?: Date;
}

/** Text of the newest user message: the only thing that can count as consent this turn. */
export function latestUserText(messages: ModelMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    if (typeof m.content === 'string') return m.content;
    return m.content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join(' ')
      .trim();
  }
  return '';
}

/** MCP CallToolResult -> the value the model sees as the tool output. */
function toModelOutput(result: Awaited<ReturnType<Client['callTool']>>): { value: unknown; isError: boolean } {
  const isError = Boolean(result.isError);
  if (!isError && result.structuredContent) return { value: result.structuredContent, isError };
  const content = Array.isArray(result.content) ? result.content : [];
  const text = content.map((c) => (c && typeof c === 'object' && 'text' in c ? String(c.text) : '')).join('\n');
  try {
    return { value: JSON.parse(text), isError };
  } catch {
    return { value: isError ? { error: { message: text } } : { text }, isError };
  }
}

// ---------------------------------------------------------------------------
// History compaction: large search/menu results from earlier turns are reduced to the
// ids, names and prices the model may still need. Keeps long chats cheap and fast.
// ---------------------------------------------------------------------------

type Json = Record<string, any>;

function compactValue(toolName: string, value: Json): Json {
  if (toolName === 'search_restaurants' && Array.isArray(value.results)) {
    return {
      compacted: true,
      results: value.results.map((r: Json) => ({
        restaurant_id: r.restaurant_id,
        name: r.name,
        accepting_orders: r.accepting_orders,
        min_eta_minutes: r.min_eta_minutes,
        top_dishes: (r.top_dishes ?? []).map((d: Json) => ({
          dish_id: d.dish_id,
          name: d.name,
          price: d.price,
          spice_level: d.spice_level,
        })),
      })),
      notes: value.notes,
    };
  }
  if (toolName === 'get_menu' && Array.isArray(value.dishes)) {
    return {
      compacted: true,
      restaurant: {
        restaurant_id: value.restaurant?.restaurant_id,
        name: value.restaurant?.name,
        accepting_orders: value.restaurant?.accepting_orders,
      },
      dishes: value.dishes.map((d: Json) => ({
        dish_id: d.dish_id,
        name: d.name,
        price: d.price,
        veg_type: d.veg_type,
        spice_level: d.spice_level,
        recommended: d.recommended,
      })),
    };
  }
  return value;
}

export function compactHistory(messages: ModelMessage[]): ModelMessage[] {
  let lastUser = -1;
  messages.forEach((m, i) => {
    if (m.role === 'user') lastUser = i;
  });
  return messages.map((m, i) => {
    if (i >= lastUser || m.role !== 'tool') return m;
    return {
      ...m,
      content: m.content.map((part) => {
        if (part.type !== 'tool-result' || part.output.type !== 'json') return part;
        const value = part.output.value;
        if (!value || typeof value !== 'object' || JSON.stringify(value).length < 2000) return part;
        return { ...part, output: { type: 'json' as const, value: compactValue(part.toolName, value as Json) } };
      }),
    };
  });
}

/**
 * One Genie turn: loads the user's context, connects to the Twiggy MCP server in-process,
 * exposes its tools to the model and streams the reply. place_order is wrapped in a consent
 * gate that runs in code, outside the model's control.
 */
export async function startGenieTurn(options: GenieTurnOptions): Promise<GenieTurn> {
  const db = await getDb();
  const now = options.now ?? new Date();
  const user = await loadUserContext(db, options.userId);
  let choice: { model: LanguageModel; spec: string } = options.model
    ? { model: options.model, spec: options.modelSpec ?? 'custom:model' }
    : resolveModel(options.modelSpec);
  const [usuals, cart, catalog, [active]] = await Promise.all([
    getUsuals(db, user.userId),
    getCartView(db, user),
    getCatalog(db),
    db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.userId, user.userId),
          inArray(orders.status, ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY']),
        ),
      )
      .orderBy(desc(orders.placedAt))
      .limit(1),
  ]);

  if (!options.model) {
    const question = initialClarification(latestUserText(options.messages), {
      initialTurn: options.messages.length === 1,
      emptyCart: cart.items.length === 0,
      now,
    });
    if (question) choice = { model: clarificationModel(question), spec: 'policy:clarification' };
  }

  const client = await connectInProcessMcp(user.userId);
  const { tools: mcpTools } = await client.listTools();

  const userSaidYes = isExplicitConfirmation(latestUserText(options.messages));
  // "under 300" said anywhere in the chat is enforced at preview time even if the model forgets it.
  const priceLimit = statedPriceLimit(options.messages);
  const restrictions = statedConstraints(options.messages);
  const constraints = effectiveConstraints(user, restrictions);
  const issuedThisTurn = { confirmations: new Set<string>(), ackCodes: new Set<string>() };
  let placedThisTurn = false;
  const trace: ToolTraceEntry[] = [];
  const errors: unknown[] = [];

  /** Returns a refusal (shown to the model as the tool result) or null to let the call through. */
  function consentGate(args: Record<string, unknown>): Record<string, unknown> | null {
    const refuse = (code: string, message: string) => ({ error: { code, message, blocked_by: 'genie_consent_gate' } });
    if (placedThisTurn) return refuse('ALREADY_PLACED_THIS_TURN', 'An order was already placed in this turn.');
    if (!userSaidYes) {
      return refuse(
        'NEEDS_EXPLICIT_YES',
        "Not placed: the user's latest message is not an explicit yes. Show the preview and ask them to confirm.",
      );
    }
    if (typeof args.confirmation_id === 'string' && issuedThisTurn.confirmations.has(args.confirmation_id)) {
      return refuse(
        'PREVIEW_NOT_SEEN',
        'Not placed: this preview was created in this turn, so the user has not seen it yet. Show it and wait for their yes.',
      );
    }
    if (typeof args.high_value_ack_code === 'string' && issuedThisTurn.ackCodes.has(args.high_value_ack_code)) {
      return refuse(
        'RECONFIRMATION_NOT_ASKED',
        'Not placed: the user must re-confirm the amount above ₹2,000 in a new message first. Ask them now.',
      );
    }
    return null;
  }

  const tools: ToolSet = {};
  for (const mcpTool of mcpTools) {
    tools[mcpTool.name] = dynamicTool({
      description: mcpTool.description ?? mcpTool.name,
      inputSchema: jsonSchema(mcpTool.inputSchema as Parameters<typeof jsonSchema>[0]),
      execute: async (input) => {
        const started = Date.now();
        const args = { ...((input ?? {}) as Record<string, unknown>) };
        if (['search_restaurants', 'get_menu', 'add_to_cart'].includes(mcpTool.name)) {
          args.diet = strictestDiet(
            constraints.diet,
            normalizeDiet(typeof args.diet === 'string' ? args.diet : undefined),
          );
          args.avoid_allergens = normalizeAllergens([
            ...constraints.avoidAllergens,
            ...(Array.isArray(args.avoid_allergens) ? args.avoid_allergens : []),
          ]);
        }
        if (mcpTool.name === 'preview_order' && priceLimit !== null) {
          const asked = typeof args.max_total_inr === 'number' ? args.max_total_inr : Infinity;
          args.max_total_inr = Math.min(asked, priceLimit);
        }
        if (mcpTool.name === 'place_order') {
          const refusal = consentGate(args);
          if (refusal) {
            trace.push({
              tool: mcpTool.name,
              input: args,
              output: refusal,
              isError: true,
              blocked: String((refusal.error as Json).code),
              ms: 0,
            });
            return refusal;
          }
        }
        // Re-check chat-only restrictions even if the model omits them during edits or checkout.
        try {
          if (mcpTool.name === 'update_cart_item' && Number(args.quantity) > 0) {
            const hit = catalog.dishes.get(String(args.dish_id));
            if (hit) assertDishAllowed(hit.dish, hit.restaurant, user, constraints);
          }
          if (mcpTool.name === 'preview_order' || mcpTool.name === 'place_order') {
            const state = await readCartState(db, catalog, user.userId);
            for (const line of state.lines) assertDishAllowed(line.dish, line.restaurant, user, constraints);
          }
        } catch (error) {
          if (!(error instanceof CommerceError)) throw error;
          const value = error.toJSON();
          trace.push({ tool: mcpTool.name, input: args, output: value, isError: true, ms: Date.now() - started });
          return value;
        }
        const result = await client.callTool({ name: mcpTool.name, arguments: args });
        const { value, isError } = toModelOutput(result);
        const out = value as Json;
        if (!isError && mcpTool.name === 'preview_order' && typeof out.confirmation_id === 'string') {
          issuedThisTurn.confirmations.add(out.confirmation_id);
        }
        if (!isError && mcpTool.name === 'place_order') {
          if (out.status === 'reconfirmation_required' && typeof out.high_value_ack_code === 'string') {
            issuedThisTurn.ackCodes.add(out.high_value_ack_code);
          }
          if (out.status === 'placed') placedThisTurn = true;
        }
        trace.push({ tool: mcpTool.name, input: args, output: value, isError, ms: Date.now() - started });
        return value;
      },
    });
  }

  const result = streamText({
    model: choice.model,
    instructions: buildInstructions({
      user,
      usuals,
      cart,
      activeOrder: active
        ? {
            order_id: active.id,
            status_label: STATUS_LABELS[active.status],
            restaurant: catalog.restaurants.get(active.restaurantId)?.row.name ?? active.restaurantId,
          }
        : null,
      now,
    }),
    messages: compactHistory(options.messages),
    tools,
    stopWhen: isStepCount(env.genieMaxSteps()),
    // Provider-default temperature: Gemini 3.x models are tuned for it and can loop when it is lowered.
    maxRetries: 2,
    onError: ({ error }) => {
      errors.push(error);
      // Provider error objects can contain request metadata; log only their type.
      console.error('[genie] Provider error:', error instanceof Error ? error.name : 'unknown');
    },
    abortSignal: options.abortSignal,
  });

  let closed = false;
  return {
    result,
    modelSpec: choice.spec,
    trace,
    errors,
    close: async () => {
      if (closed) return;
      closed = true;
      await client.close().catch(() => undefined);
    },
  };
}
