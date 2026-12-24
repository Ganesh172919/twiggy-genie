import { describe, expect, it } from 'vitest';
import { readCookie, readJson } from '@/lib/http';
import { GET as search } from '@/app/api/restaurants/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as demo } from '@/app/api/auth/demo/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { evalToken } from './helpers';

describe('HTTP boundaries', () => {
  it('rejects cross-site authentication changes before creating or deleting sessions', async () => {
    for (const handler of [login, signup, demo, logout]) {
      const response = await handler(
        new Request('http://localhost:3000/api/auth/test', {
          method: 'POST',
          headers: { host: 'localhost:3000', origin: 'https://foreign.example', 'content-type': 'application/json' },
          body: '{}',
        }),
      );
      expect(response.status).toBe(403);
    }
  });

  it('counts request size in UTF-8 bytes', async () => {
    await expect(
      readJson(
        new Request('http://localhost/', { method: 'POST', body: JSON.stringify({ value: 'अ'.repeat(20) }) }),
        40,
      ),
    ).rejects.toMatchObject({ status: 413 });
  });

  it('treats malformed session cookie encoding as unauthenticated', () => {
    expect(
      readCookie(new Request('http://localhost/', { headers: { cookie: 'twg_session=%broken' } }), 'twg_session'),
    ).toBeUndefined();
  });

  it('rejects invalid search ranges instead of silently ignoring them', async () => {
    const { token } = await evalToken({ diet: 'veg', city: 'Bengaluru' });
    for (const query of ['max_price=-1', 'min_rating=6', 'max_spice=9', 'limit=100', 'max_eta=1.5']) {
      expect(
        (
          await search(
            new Request(`http://localhost/api/restaurants?${query}`, { headers: { authorization: `Bearer ${token}` } }),
          )
        ).status,
      ).toBe(400);
    }
  });
});
