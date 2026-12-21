/**
 * End-to-end check of a running Twiggy MCP server over real HTTP, using the official MCP client.
 *
 *   npm run mcp:smoke -- --base-url https://your-app.vercel.app
 *   npm run mcp:smoke -- --base-url http://localhost:3000 --legacy     (2025-era initialize handshake)
 */
import './load-env';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const baseUrl = (arg('base-url', process.env.TWIGGY_BASE_URL ?? 'http://localhost:3000') ?? '').replace(/\/$/, '');
const legacy = process.argv.includes('--legacy');

async function main() {
  let token = arg('token', process.env.TWIGGY_TOKEN);
  if (!token) {
    const res = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 }),
    });
    if (res.status !== 201) throw new Error(`POST /api/eval/token -> ${res.status} ${await res.text()}`);
    token = ((await res.json()) as { token: string }).token;
    console.log('✓ got an eval token for a fresh veg + peanut-allergic user in Bengaluru');
  }

  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: 'twiggy-smoke', version: '1.0.0' }, legacy ? {} : { versionNegotiation: { mode: 'auto' } });
  await client.connect(transport);
  console.log(`✓ connected (${client.getProtocolEra()} protocol era)`);

  const { tools } = await client.listTools();
  console.log(`✓ ${tools.length} tools: ${tools.map((t) => t.name).join(', ')}`);

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      structuredContent?: any;
      content?: Array<{ text?: string }>;
    };
    return result.isError ? { error: JSON.parse(result.content?.[0]?.text ?? '{}').error } : { data: result.structuredContent };
  };
  const expectError = (label: string, r: { error?: { code: string } }, code: string) => {
    if (r.error?.code !== code) throw new Error(`${label}: expected ${code}, got ${JSON.stringify(r)}`);
    console.log(`✓ ${label} -> ${code}`);
  };

  const search = await call('search_restaurants', { query: 'dosa', max_price: 300 });
  console.log(`✓ search_restaurants: ${search.data.results.length} results, notes: ${search.data.notes.join(' | ') || 'none'}`);
  const menu = await call('get_menu', { restaurant_id: 'R001' });
  console.log(`✓ get_menu R001: ${menu.data.dishes.length} safe dishes, ${menu.data.hidden_dish_count} hidden`);

  expectError('add_to_cart D0010 (Lemon Rice, peanut)', await call('add_to_cart', { dish_id: 'D0010' }), 'ALLERGEN_CONFLICT');
  expectError('add_to_cart D0002 (Chettinad Chicken)', await call('add_to_cart', { dish_id: 'D0002' }), 'DIET_CONFLICT');
  const added = await call('add_to_cart', { dish_id: 'D0001', quantity: 1 });
  console.log(`✓ add_to_cart D0001: cart total ₹${added.data.cart.total}`);

  expectError('place_order with an invented id', await call('place_order', { confirmation_id: 'cnf_FAKE' }), 'CONFIRMATION_NOT_FOUND');
  const preview = await call('preview_order');
  console.log(`✓ preview_order: ₹${preview.data.total}, ETA ${preview.data.eta_minutes} min, ${preview.data.confirmation_id}`);
  const placed = await call('place_order', { confirmation_id: preview.data.confirmation_id });
  console.log(`✓ place_order: ${placed.data.order.order_id} ${placed.data.order.status}`);
  expectError('place_order reusing the id', await call('place_order', { confirmation_id: preview.data.confirmation_id }), 'CONFIRMATION_ALREADY_USED');

  const tracked = await call('track_order');
  console.log(`✓ track_order: ${tracked.data.status_label}`);
  const cancelled = await call('cancel_order', { order_id: tracked.data.order_id, reason: 'smoke test' });
  console.log(`✓ cancel_order: ${cancelled.data.status}`);

  await client.close();
  console.log('\nAll MCP smoke checks passed.');
}

main().catch((error) => {
  console.error('✗', error instanceof Error ? error.message : error);
  process.exit(1);
});
