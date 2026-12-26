/** Starts an isolated production server and exercises real HTTP routes. No LLM or external DB required. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const port = Number(process.env.HTTP_TEST_PORT || 3100);
const base = `http://127.0.0.1:${port}`;
const results: Array<{ name: string; passed: boolean; ms: number; error?: string }> = [];
const started = Date.now();
let log = '';
const server = spawn(
  process.execPath,
  [path.resolve('node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)],
  {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      DATABASE_URL: '',
      PGLITE_DIR: 'memory://',
      ORDER_SIM_SPEED: '600',
      GENIE_MODEL: 'google:gemini-3.5-flash-lite',
      GOOGLE_GENERATIVE_AI_API_KEY: '',
      GEMINI_API_KEY: '',
      GROQ_API_KEY: '',
      OPENROUTER_API_KEY: '',
      LLM_API_KEY: '',
      EVAL_TOKEN_ENABLED: 'true',
    },
  },
);
server.stdout.on('data', (data) => {
  log = (log + data).slice(-12000);
});
server.stderr.on('data', (data) => {
  log = (log + data).slice(-12000);
});
server.on('error', (error) => {
  log += String(error);
});

async function request(
  route: string,
  options: { method?: string; body?: unknown; cookie?: string; token?: string; status?: number; origin?: string } = {},
) {
  const response = await fetch(base + route, {
    method: options.method ?? 'GET',
    signal: AbortSignal.timeout(15000),
    headers: {
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.origin ? { origin: options.origin } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json();
  assert.equal(
    response.status,
    options.status ?? 200,
    `${options.method ?? 'GET'} ${route}: ${JSON.stringify(data).replace(/twg_[A-Za-z0-9_-]+/g, '[REDACTED]')}`,
  );
  return { response, data };
}
const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0];
const post = (route: string, body: unknown, cookie: string, status = 200) =>
  request(route, { method: 'POST', body, cookie, status });
const guest = async () =>
  cookieOf(
    (
      await request('/api/auth/demo', {
        method: 'POST',
        body: { city: 'Bengaluru', diet: 'veg', allergens: ['peanut'] },
        status: 201,
      })
    ).response,
  );
async function scenario(name: string, run: () => Promise<void>) {
  const start = Date.now();
  try {
    await run();
    results.push({ name, passed: true, ms: Date.now() - start });
    console.log(`PASS ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push({ name, passed: false, ms: Date.now() - start, error: message });
    console.error(`FAIL ${name}: ${message}`);
  }
}

async function main() {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) throw new Error(`Production server exited: ${log}`);
    try {
      const r = await fetch(base + '/api/health', { signal: AbortSignal.timeout(4000) });
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {
      /* server starting */
    }
    await delay(500);
  }
  if (!ready) throw new Error(`Production server did not become healthy: ${log}`);

  await scenario('Seeded health, anonymous access and protected pages', async () => {
    const { data } = await request('/api/health');
    assert.equal(data.restaurants, 120);
    assert.equal(data.dishes, 3000);
    assert.equal(data.llm_configured, false);
    const home = await fetch(base);
    assert.ok((await home.text()).replace(/<!--[\s\S]*?-->/g, '').includes(`${base}/mcp`), 'Loopback MCP examples must use HTTP.');
    const proxiedHome = await fetch(base, { headers: { 'x-forwarded-host': 'twiggy.example', 'x-forwarded-proto': 'https' } });
    assert.ok((await proxiedHome.text()).replace(/<!--[\s\S]*?-->/g, '').includes('https://twiggy.example/mcp'), 'Proxy MCP examples must honor HTTPS.');
    await request('/api/cart', { status: 401 });
    for (const route of ['/chat', '/restaurants', '/profile', '/orders']) {
      const r = await fetch(base + route, { redirect: 'manual' });
      assert.equal(r.status, 307);
      assert.match(r.headers.get('location')!, /login/);
      await r.body?.cancel();
    }
  });

  await scenario('Signup, duplicate rejection, login, profile, token revocation and logout', async () => {
    const email = `http-${Date.now()}@example.com`;
    const body = {
      name: 'HTTP Test',
      email,
      password: 'HTTP-test-password-2491',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      address_line: 'Test address',
      budget: 500,
    };
    const created = await request('/api/auth/signup', { method: 'POST', body, status: 201 });
    let cookie = cookieOf(created.response);
    assert.match(created.response.headers.get('set-cookie')!, /HttpOnly/);
    await request('/api/auth/signup', { method: 'POST', body, status: 409 });
    await post('/api/auth/login', { email, password: 'wrong' }, '', 401);
    cookie = cookieOf((await post('/api/auth/login', { email, password: body.password }, '')).response);
    const profile = await request('/api/me', { method: 'PATCH', body: { budget: 650 }, cookie });
    assert.equal(profile.data.profile.default_budget, 650);
    const profilePage = await fetch(base + '/profile', { headers: { cookie } });
    assert.ok((await profilePage.text()).includes(`${base}/mcp`), 'Profile MCP connection must use the loopback origin.');
    const minted = await post('/api/tokens', { label: 'HTTP smoke' }, cookie, 201);
    const token = minted.data.token;
    await request('/api/me', { token });
    const listed = await request('/api/tokens', { cookie });
    assert.equal(listed.data.tokens[0].token, undefined);
    await request(`/api/tokens/${minted.data.id}`, { method: 'DELETE', cookie });
    await request('/api/me', { token, status: 401 });
    await post('/api/auth/logout', {}, cookie);
    await request('/api/me', { cookie, status: 401 });
  });

  await scenario('Guest profile, search filters, safe menu and input validation', async () => {
    const cookie = await guest();
    const found = await request('/api/restaurants?max_price=300&max_eta=30&min_spice=3', { cookie });
    assert.ok(found.data.results.length);
    for (const restaurant of found.data.results)
      for (const dish of restaurant.top_dishes) {
        assert.ok(dish.price <= 300 && dish.eta_minutes <= 30 && dish.spice_level >= 3);
        assert.equal(dish.veg_type, 'veg');
        assert.ok(!dish.allergens.includes('peanut'));
      }
    const menu = await request('/api/restaurants/R001/menu', { cookie });
    assert.ok(menu.data.dishes.some((d: any) => d.dish_id === 'D0001'));
    assert.ok(!menu.data.dishes.some((d: any) => ['D0002', 'D0010'].includes(d.dish_id)));
    await request('/api/restaurants?min_rating=9', { cookie, status: 400 });
    await request('/api/cart/items', { method: 'POST', body: { dish_id: 'D0001', quantity: -1 }, cookie, status: 400 });
    await request('/api/restaurants/R999/menu', { cookie, status: 404 });
  });

  await scenario('Cart safety, edits, restored-cart invalidation and explicit restaurant switch', async () => {
    const cookie = await guest();
    assert.equal(
      (await post('/api/cart/items', { dish_id: 'D0010' }, cookie, 422)).data.error.code,
      'ALLERGEN_CONFLICT',
    );
    assert.equal((await post('/api/cart/items', { dish_id: 'D0002' }, cookie, 422)).data.error.code, 'DIET_CONFLICT');
    await post('/api/cart/items', { dish_id: 'D0001' }, cookie);
    const preview = (await post('/api/orders/preview', {}, cookie)).data;
    await request('/api/cart/items/D0001', { method: 'PATCH', body: { quantity: 2 }, cookie });
    await request('/api/cart/items/D0001', { method: 'PATCH', body: { quantity: 1 }, cookie });
    assert.equal(
      (await post('/api/orders', { confirmation_id: preview.confirmation_id }, cookie, 409)).data.error.code,
      'CART_CHANGED_SINCE_PREVIEW',
    );
    await post('/api/cart/items', { dish_id: 'D0153' }, cookie, 409);
    const replaced = await post('/api/cart/items', { dish_id: 'D0153', replace_cart: true }, cookie);
    assert.equal(replaced.data.replaced_previous_cart, true);
    await request('/api/cart/items/D0153', { method: 'DELETE', cookie });
    assert.equal((await request('/api/cart', { cookie })).data.item_count, 0);
    await request('/api/cart', { method: 'DELETE', cookie });
  });

  await scenario('Preview, high-value second confirmation, SSE, cancellation and cross-user isolation', async () => {
    const cookie = await guest();
    const other = await guest();
    await post('/api/cart/items', { dish_id: 'D0001', quantity: 7 }, cookie);
    await post('/api/orders/preview', { max_total_inr: 2000 }, cookie, 422);
    const preview = (await post('/api/orders/preview', {}, cookie)).data;
    assert.equal(preview.total, 2401);
    await post('/api/orders', { confirmation_id: preview.confirmation_id }, other, 404);
    const ack = (await post('/api/orders', { confirmation_id: preview.confirmation_id }, cookie, 202)).data;
    assert.equal(ack.order_placed, false);
    assert.equal((await request('/api/orders', { cookie })).data.orders.length, 0);
    const placed = (
      await post(
        '/api/orders',
        { confirmation_id: preview.confirmation_id, high_value_ack_code: ack.high_value_ack_code },
        cookie,
        201,
      )
    ).data;
    const id = placed.order.order_id;
    await post('/api/orders', { confirmation_id: preview.confirmation_id }, cookie, 409);
    await request(`/api/orders/${id}`, { cookie: other, status: 404 });
    await request(`/api/orders/${id}/events`, { cookie: other, status: 404 });
    const controller = new AbortController();
    const stream = await fetch(`${base}/api/orders/${id}/events`, { headers: { cookie }, signal: controller.signal });
    assert.match(stream.headers.get('content-type')!, /text\/event-stream/);
    const reader = stream.body!.getReader();
    let text = '';
    while (!text.includes('event: order')) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += new TextDecoder().decode(chunk.value);
    }
    assert.ok(text.includes(id));
    await reader.cancel();
    controller.abort();
    assert.equal((await post(`/api/orders/${id}/cancel`, { reason: 'HTTP test' }, cookie)).data.status, 'CANCELLED');
    await post(`/api/orders/${id}/cancel`, {}, cookie, 409);
    assert.equal((await request('/api/orders', { cookie })).data.orders[0].status, 'CANCELLED');
  });

  await scenario('Live simulator reaches delivered and prevents late cancellation', async () => {
    const cookie = await guest();
    await post('/api/cart/items', { dish_id: 'D0001' }, cookie);
    const preview = (await post('/api/orders/preview', {}, cookie)).data;
    const placed = (await post('/api/orders', { confirmation_id: preview.confirmation_id }, cookie, 201)).data;
    let tracked = placed.order;
    for (let i = 0; i < 30 && tracked.status !== 'DELIVERED'; i++) {
      await delay(300);
      tracked = (await request(`/api/orders/${tracked.order_id}`, { cookie })).data;
    }
    assert.equal(tracked.status, 'DELIVERED');
    assert.ok(tracked.timeline.every((step: any) => step.reached));
    await post(`/api/orders/${tracked.order_id}/cancel`, {}, cookie, 409);
  });

  await scenario('Eval contract and official MCP client in both protocol modes', async () => {
    for (const legacy of [false, true]) {
      const token = (
        await request('/api/eval/token', {
          method: 'POST',
          body: { city: 'Bengaluru', diet: 'jain', allergens: ['gluten'], budget: 500 },
          status: 201,
        })
      ).data.token;
      const client = new Client(
        { name: 'http-regression', version: '1.0.0' },
        legacy ? {} : { versionNegotiation: { mode: 'auto' } },
      );
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
            requestInit: { headers: { authorization: `Bearer ${token}` } },
          }),
        );
        const tools = (await client.listTools()).tools;
        for (const name of [
          'search_restaurants',
          'get_menu',
          'add_to_cart',
          'view_cart',
          'preview_order',
          'place_order',
          'track_order',
          'cancel_order',
        ])
          assert.ok(tools.some((tool) => tool.name === name && tool.outputSchema));
        const profile = await client.callTool({ name: 'get_profile', arguments: {} });
        assert.ok(!profile.isError);
      } finally {
        await client.close();
      }
    }
  });

  await scenario('Chat missing-key stream and cross-site auth protection', async () => {
    const cookie = await guest();
    const r = await fetch(base + '/api/chat', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hi' }] }] }),
    });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /not configured/);
    for (const route of ['/api/auth/login', '/api/auth/signup', '/api/auth/demo', '/api/auth/logout', '/api/chat'])
      await request(route, { method: 'POST', body: {}, cookie, origin: 'https://foreign.example', status: 403 });
  });
}

try {
  await main();
} catch (error) {
  results.push({ name: 'Test infrastructure', passed: false, ms: 0, error: String(error) });
  console.error(String(error));
} finally {
  server.kill();
  await Promise.race([once(server, 'exit'), delay(3000)]);
  const report = {
    run_at: new Date().toISOString(),
    mode: 'isolated production server, no live LLM',
    passed: results.filter((r) => r.passed).length,
    total: results.length,
    ms: Date.now() - started,
    results,
  };
  await mkdir('evals/results', { recursive: true });
  await writeFile('evals/results/http-latest.json', JSON.stringify(report, null, 2) + '\n');
  await writeFile(
    'evals/results/http-latest.md',
    `# Production HTTP regression report\n\n${report.run_at} · ${report.passed}/${report.total} scenarios passed · ${(report.ms / 1000).toFixed(1)} seconds.\n\n${report.mode}.\n\n| Scenario | Result |\n| --- | --- |\n${results.map((r) => `| ${r.name} | ${r.passed ? 'PASS' : `FAIL: ${r.error?.replace(/\|/g, '/')}`} |`).join('\n')}\n\nLive LLM quality, microphone input and hosted uptime require separate verification.\n`,
  );
  console.log(`${report.passed}/${report.total} production HTTP scenarios passed.`);
  if (results.some((r) => !r.passed)) {
    console.error(log.slice(-4000));
    process.exitCode = 1;
  }
}
