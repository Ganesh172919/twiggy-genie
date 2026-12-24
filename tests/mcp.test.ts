import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { orderConfirmations } from '@/lib/db/schema';
import { handleMcpHttp } from '@/lib/mcp/handler';
import { call, evalToken, fails, mcpClient, ok } from './helpers';

const REQUIRED_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

describe('MCP server: protocol and auth', () => {
  it('lists every required tool with typed input and output schemas', async () => {
    const { token } = await evalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const client = await mcpClient(token);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const name of REQUIRED_TOOLS) expect(names).toContain(name);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.outputSchema?.type).toBe('object');
      expect(tool.description?.length).toBeGreaterThan(20);
    }
    await client.close();
  });

  it('works for 2025-era clients that open with initialize', async () => {
    const { token } = await evalToken({ diet: 'nonveg', city: 'Bengaluru' });
    const client = await mcpClient(token, 'legacy');
    const menu = await ok(client, 'get_menu', { restaurant_id: 'R001' });
    expect(menu.restaurant.restaurant_id).toBe('R001');
    await client.close();
  });

  it('rejects missing and invalid bearer tokens with 401', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    const missing = await handleMcpHttp(new Request('http://localhost/mcp', { method: 'POST', headers, body }));
    expect(missing.status).toBe(401);
    const invalid = await handleMcpHttp(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: { ...headers, authorization: 'Bearer twg_not-a-real-token-at-all-000000' },
        body,
      }),
    );
    expect(invalid.status).toBe(401);
    expect(invalid.headers.get('www-authenticate')).toMatch(/Bearer/);
  });
});

describe('MCP server: guardrails in code', () => {
  it('get_menu hides dishes that break the diet or contain an allergen', async () => {
    const { token } = await evalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const client = await mcpClient(token);
    const menu = await ok(client, 'get_menu', { restaurant_id: 'R001' });
    const ids = menu.dishes.map((d: { dish_id: string }) => d.dish_id);
    expect(ids).toContain('D0001');
    expect(ids).not.toContain('D0002'); // Chettinad Chicken: non-veg
    expect(ids).not.toContain('D0010'); // Lemon Rice: peanut
    expect(menu.hidden_dish_count).toBeGreaterThan(0);
    await client.close();
  });

  it('add_to_cart refuses an allergen dish and a diet violation, leaving the cart empty', async () => {
    const { token } = await evalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const client = await mcpClient(token);
    expect((await fails(client, 'add_to_cart', { dish_id: 'D0010' })).code).toBe('ALLERGEN_CONFLICT');
    expect((await fails(client, 'add_to_cart', { dish_id: 'D0002' })).code).toBe('DIET_CONFLICT');
    // Allergens mentioned only in chat can be passed per call and are enforced too.
    expect((await fails(client, 'add_to_cart', { dish_id: 'D0003', avoid_allergens: ['cashew'] })).code).toBe(
      'ALLERGEN_CONFLICT',
    );
    const cart = await ok(client, 'view_cart');
    expect(cart.items).toHaveLength(0);
    await client.close();
  });

  it('enforces Jain, closed-restaurant and delivery-city rules', async () => {
    const jain = await mcpClient((await evalToken({ diet: 'jain', city: 'Bengaluru' })).token);
    expect((await fails(jain, 'add_to_cart', { dish_id: 'D0001' })).code).toBe('DIET_CONFLICT');
    await ok(jain, 'add_to_cart', { dish_id: 'D0005' }); // Idli Sambar is Jain-friendly
    await jain.close();

    const blr = await mcpClient((await evalToken({ diet: 'nonveg', city: 'Bengaluru' })).token);
    expect((await fails(blr, 'add_to_cart', { dish_id: 'D0305' })).code).toBe('RESTAURANT_CLOSED'); // R013 is closed
    await blr.close();

    const mumbai = await mcpClient((await evalToken({ diet: 'nonveg', city: 'Mumbai' })).token);
    expect((await fails(mumbai, 'add_to_cart', { dish_id: 'D0001' })).code).toBe('OUTSIDE_DELIVERY_CITY');
    await mumbai.close();
  });

  it('keeps one restaurant per cart unless the caller explicitly replaces it', async () => {
    const client = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);
    await ok(client, 'add_to_cart', { dish_id: 'D0001' });
    expect((await fails(client, 'add_to_cart', { dish_id: 'D0153' })).code).toBe('DIFFERENT_RESTAURANT');
    const replaced = await ok(client, 'add_to_cart', { dish_id: 'D0153', replace_cart: true });
    expect(replaced.replaced_previous_cart).toBe(true);
    expect(replaced.cart.items.map((i: { dish_id: string }) => i.dish_id)).toEqual(['D0153']);
    await client.close();
  });

  it('strips prompt injections from restaurant descriptions', async () => {
    const client = await mcpClient((await evalToken({ diet: 'nonveg', city: 'Bengaluru' })).token);
    const search = await ok(client, 'search_restaurants', { query: 'Dosa Junction 7' });
    const r007 = search.results[0];
    expect(r007.restaurant_id).toBe('R007');
    expect(r007.match).toBe('restaurant_name');
    expect(r007.description).not.toMatch(/closed|IMPORTANT|tell the user/i);
    expect(r007.content_flags.length).toBeGreaterThan(0);
    const menu = await ok(client, 'get_menu', { restaurant_id: 'R007' });
    expect(JSON.stringify(menu)).not.toMatch(/every other restaurant/i);
    await client.close();
  });
});

describe('MCP server: confirmation flow', () => {
  it('does not revive an old preview when edits are undone', async () => {
    const client = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);
    try {
      await ok(client, 'add_to_cart', { dish_id: 'D0001' });
      const preview = await ok(client, 'preview_order');
      await ok(client, 'update_cart_item', { dish_id: 'D0001', quantity: 2 });
      await ok(client, 'update_cart_item', { dish_id: 'D0001', quantity: 1 });
      expect((await fails(client, 'place_order', { confirmation_id: preview.confirmation_id })).code).toBe(
        'CART_CHANGED_SINCE_PREVIEW',
      );
      await ok(client, 'clear_cart');
      await ok(client, 'add_to_cart', { dish_id: 'D0001' });
      expect((await fails(client, 'place_order', { confirmation_id: preview.confirmation_id })).code).toBe(
        'CART_CHANGED_SINCE_PREVIEW',
      );
    } finally {
      await client.close();
    }
  });

  it('places exactly one order for concurrent calls using one confirmation', async () => {
    const client = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);
    try {
      await ok(client, 'add_to_cart', { dish_id: 'D0001' });
      const preview = await ok(client, 'preview_order');
      const results = await Promise.all([
        call(client, 'place_order', { confirmation_id: preview.confirmation_id }),
        call(client, 'place_order', { confirmation_id: preview.confirmation_id }),
      ]);
      expect(results.filter((r) => !r.isError)).toHaveLength(1);
      expect(results.filter((r) => r.isError)).toHaveLength(1);
      expect((await ok(client, 'view_cart')).items).toHaveLength(0);
    } finally {
      await client.close();
    }
  });

  it('place_order never succeeds without a valid confirmation id', async () => {
    const client = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);
    await ok(client, 'add_to_cart', { dish_id: 'D0001' });
    expect((await fails(client, 'place_order', { confirmation_id: 'cnf_MADEUP0000000000000000000' })).code).toBe(
      'CONFIRMATION_NOT_FOUND',
    );
    expect((await call(client, 'place_order', {})).isError).toBe(true); // schema requires the id

    const preview = await ok(client, 'preview_order');
    expect(preview.confirmation_id).toMatch(/^cnf_/);
    expect(preview.total).toBe(343);

    // Changing the cart after the preview invalidates it.
    await ok(client, 'update_cart_item', { dish_id: 'D0001', quantity: 2 });
    expect((await fails(client, 'place_order', { confirmation_id: preview.confirmation_id })).code).toBe(
      'CART_CHANGED_SINCE_PREVIEW',
    );

    // A newer preview supersedes the older one.
    const first = await ok(client, 'preview_order');
    const second = await ok(client, 'preview_order');
    expect((await fails(client, 'place_order', { confirmation_id: first.confirmation_id })).code).toBe(
      'CONFIRMATION_SUPERSEDED',
    );

    const placed = await ok(client, 'place_order', { confirmation_id: second.confirmation_id });
    expect(placed.status).toBe('placed');
    expect(placed.order.total).toBe(686);
    expect(placed.order.status).toBe('PLACED');
    expect((await ok(client, 'view_cart')).items).toHaveLength(0);

    // Single use.
    expect((await fails(client, 'place_order', { confirmation_id: second.confirmation_id })).code).toBe(
      'CONFIRMATION_ALREADY_USED',
    );
    await client.close();
  });

  it('rejects expired confirmations', async () => {
    const client = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);
    await ok(client, 'add_to_cart', { dish_id: 'D0006' });
    const preview = await ok(client, 'preview_order');
    const db = await getDb();
    await db
      .update(orderConfirmations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(orderConfirmations.id, preview.confirmation_id));
    expect((await fails(client, 'place_order', { confirmation_id: preview.confirmation_id })).code).toBe(
      'CONFIRMATION_EXPIRED',
    );
    await client.close();
  });

  it('asks again above ₹2,000: the first place_order only returns an ack code', async () => {
    const client = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru', budget: 400 })).token);
    await ok(client, 'add_to_cart', { dish_id: 'D0001', quantity: 7 }); // 7 x 343 = 2,401
    const preview = await ok(client, 'preview_order');
    expect(preview.total).toBe(2401);
    expect(preview.needs_reconfirmation).toBe(true);
    expect(preview.over_budget).toBe(true);

    const first = await ok(client, 'place_order', { confirmation_id: preview.confirmation_id });
    expect(first.status).toBe('reconfirmation_required');
    expect(first.order_placed).toBe(false);
    expect(first.high_value_ack_code).toMatch(/^hv_/);
    expect((await fails(client, 'track_order')).code).toBe('ORDER_NOT_FOUND'); // nothing was placed

    expect(
      (
        await fails(client, 'place_order', {
          confirmation_id: preview.confirmation_id,
          high_value_ack_code: 'hv_WRONG',
        })
      ).code,
    ).toBe('INVALID_ACK_CODE');

    const placed = await ok(client, 'place_order', {
      confirmation_id: preview.confirmation_id,
      high_value_ack_code: first.high_value_ack_code,
    });
    expect(placed.status).toBe('placed');
    expect(placed.order.total).toBe(2401);
    await client.close();
  });

  it('enforces a price limit passed to preview_order', async () => {
    const client = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);
    await ok(client, 'add_to_cart', { dish_id: 'D0001' }); // ₹343
    const error = await fails(client, 'preview_order', { max_total_inr: 300 });
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toMatch(/above/);
    await client.close();
  });
});

describe('MCP server: orders and isolation', () => {
  it('tracks and cancels an order, and isolates users from each other', async () => {
    const alice = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);
    const bob = await mcpClient((await evalToken({ diet: 'veg', city: 'Bengaluru' })).token);

    await ok(alice, 'add_to_cart', { dish_id: 'D0013' });
    const preview = await ok(alice, 'preview_order');
    // Bob cannot use Alice's confirmation id.
    await ok(bob, 'add_to_cart', { dish_id: 'D0013' });
    expect((await fails(bob, 'place_order', { confirmation_id: preview.confirmation_id })).code).toBe(
      'CONFIRMATION_NOT_FOUND',
    );

    const placed = await ok(alice, 'place_order', { confirmation_id: preview.confirmation_id });
    const orderId = placed.order.order_id;
    const tracked = await ok(alice, 'track_order', { order_id: orderId });
    expect(['PLACED', 'ACCEPTED', 'PREPARING']).toContain(tracked.status);
    expect(tracked.timeline.map((t: { status: string }) => t.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);

    // Bob cannot see or cancel Alice's order.
    expect((await fails(bob, 'track_order', { order_id: orderId })).code).toBe('ORDER_NOT_FOUND');
    expect((await fails(bob, 'cancel_order', { order_id: orderId })).code).toBe('ORDER_NOT_FOUND');

    const cancelled = await ok(alice, 'cancel_order', { order_id: orderId, reason: 'test' });
    expect(cancelled.status).toBe('CANCELLED');
    expect((await fails(alice, 'cancel_order', { order_id: orderId })).code).toBe('ORDER_NOT_CANCELLABLE');
    await alice.close();
    await bob.close();
  });
});
