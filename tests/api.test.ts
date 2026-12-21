import { describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as addItem } from '@/app/api/cart/items/route';
import { GET as getCart } from '@/app/api/cart/route';
import { POST as chat } from '@/app/api/chat/route';
import { GET as me, PATCH as patchMe } from '@/app/api/me/route';
import { POST as createToken } from '@/app/api/tokens/route';
import { evalToken } from './helpers';

const BASE = 'http://localhost:3000';

function jsonRequest(path: string, body: unknown, init: RequestInit = {}) {
  return new Request(`${BASE}${path}`, {
    method: 'POST',
    ...init,
    headers: { 'content-type': 'application/json', host: 'localhost:3000', ...(init.headers ?? {}) },
    body: JSON.stringify(body),
  });
}

function cookieFrom(response: Response): string {
  const header = response.headers.get('set-cookie') ?? '';
  return header.split(';')[0];
}

describe('auth and profile', () => {
  const email = `asha${Date.now()}@example.com`;

  it('signs up, logs in, reads and updates the profile', async () => {
    const created = await signup(
      jsonRequest('/api/auth/signup', {
        name: 'Asha',
        email,
        password: 'correct horse battery',
        diet: 'jain',
        allergens: ['Peanuts'],
        city: 'mumbai',
        locality: 'Powai',
        address_line: 'Flat 4, Lake Homes',
        budget: 600,
      }),
    );
    expect(created.status).toBe(201);
    const cookie = cookieFrom(created);
    expect(cookie).toMatch(/^twg_session=sess_/);
    expect(created.headers.get('set-cookie')).toMatch(/HttpOnly/);

    const profile = await (await me(new Request(`${BASE}/api/me`, { headers: { cookie } }))).json();
    expect(profile.profile).toMatchObject({ diet: 'jain', allergens: ['peanut'], city: 'Mumbai', locality: 'Powai', default_budget: 600 });

    expect((await signup(jsonRequest('/api/auth/signup', { name: 'Dup', email, password: 'xxxxxxxx1', diet: 'veg', city: 'Pune', address_line: 'abc' }))).status).toBe(409);
    expect((await login(jsonRequest('/api/auth/login', { email, password: 'wrong password' }))).status).toBe(401);
    const ok = await login(jsonRequest('/api/auth/login', { email: email.toUpperCase(), password: 'correct horse battery' }));
    expect(ok.status).toBe(200);

    const patched = await patchMe(
      new Request(`${BASE}/api/me`, {
        method: 'PATCH',
        headers: { cookie: cookieFrom(ok), 'content-type': 'application/json', host: 'localhost:3000' },
        body: JSON.stringify({ diet: 'veg', budget: 800 }),
      }),
    );
    expect((await patched.json()).profile).toMatchObject({ diet: 'veg', default_budget: 800 });
  });

  it('blocks cross-site writes made with a session cookie', async () => {
    const created = await signup(
      jsonRequest('/api/auth/signup', {
        name: 'Ravi',
        email: `ravi${Date.now()}@example.com`,
        password: 'another good password',
        diet: 'veg',
        city: 'Bengaluru',
        address_line: '12 MG Road',
      }),
    );
    const cookie = cookieFrom(created);
    const evil = await addItem(
      jsonRequest('/api/cart/items', { dish_id: 'D0001' }, { headers: { cookie, origin: 'https://evil.example' } }),
    );
    expect(evil.status).toBe(403);
    const chatRequest = await chat(
      jsonRequest('/api/chat', { messages: [] }, { headers: { cookie, origin: 'https://evil.example' } }),
    );
    expect(chatRequest.status).toBe(403);
    const same = await addItem(jsonRequest('/api/cart/items', { dish_id: 'D0001' }, { headers: { cookie, origin: BASE } }));
    expect(same.status).toBe(200);
  });

  it('accepts eval bearer tokens on the REST API but does not let them mint new tokens', async () => {
    const { token } = await evalToken({ diet: 'veg', city: 'Bengaluru' });
    const cart = await getCart(new Request(`${BASE}/api/cart`, { headers: { authorization: `Bearer ${token}` } }));
    expect(cart.status).toBe(200);
    const mint = await createToken(jsonRequest('/api/tokens', { label: 'x' }, { headers: { authorization: `Bearer ${token}` } }));
    expect(mint.status).toBe(403);
    expect((await getCart(new Request(`${BASE}/api/cart`))).status).toBe(401);
  });
});

describe('eval token contract', () => {
  it('creates a fresh user with the given profile', async () => {
    const a = await evalToken({ diet: 'eggetarian', allergens: ['shellfish'], city: 'Chennai', budget: 750 });
    const b = await evalToken({ diet: 'eggetarian', allergens: ['shellfish'], city: 'Chennai', budget: 750 });
    expect(a.token).toMatch(/^twg_/);
    expect(a.profile.user_id).not.toBe(b.profile.user_id);
    expect(a.profile).toMatchObject({ diet: 'eggetarian', allergens: ['shellfish'], city: 'Chennai', default_budget: 750 });
  });
});

describe('Genie without an LLM key', () => {
  it('answers with a clear notice instead of failing', async () => {
    const previous = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const { token } = await evalToken({ diet: 'veg', city: 'Bengaluru' });
    const response = await chat(
      jsonRequest(
        '/api/chat',
        { messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hi' }] }] },
        { headers: { authorization: `Bearer ${token}` } },
      ),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(/not configured/);
    if (previous) process.env.GOOGLE_GENERATIVE_AI_API_KEY = previous;
  });
});
