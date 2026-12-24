'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ProfileFields, type ProfileFieldValues } from './ProfileFields';

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) return { ok: true };
    const data = await response.json().catch(() => ({}));
    const issues = data?.error?.details?.issues as Array<{ path: string; message: string }> | undefined;
    return {
      ok: false,
      error: issues?.length ? issues.map((i) => `${i.path}: ${i.message}`).join('; ') : data?.error?.message,
    };
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}

const DEFAULT_PROFILE: ProfileFieldValues = {
  city: 'Bengaluru',
  locality: 'MG Road',
  diet: 'veg',
  allergens: [],
  budget: 500,
};

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const result = await postJson('/api/auth/login', { email, password });
    setBusy(false);
    if (!result.ok) return setError(result.error ?? 'Login failed');
    router.push('/chat');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <label>
        <span className="label">Email</span>
        <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        <span className="label">Password</span>
        <input
          className="input"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>
      <p className="text-center text-sm text-stone-500">
        New here?{' '}
        <Link className="text-brand-700 underline" href="/signup">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [profile, setProfile] = useState<ProfileFieldValues>(DEFAULT_PROFILE);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const result = await postJson('/api/auth/signup', {
      name,
      email,
      password,
      address_line: addressLine,
      ...profile,
    });
    setBusy(false);
    if (!result.ok) return setError(result.error ?? 'Sign-up failed');
    router.push('/chat');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="label">Name</span>
          <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          <span className="label">Email</span>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
      </div>
      <label>
        <span className="label">Password (8+ characters)</span>
        <input
          className="input"
          type="password"
          minLength={8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label>
        <span className="label">Delivery address (flat, building, street)</span>
        <input
          className="input"
          required
          minLength={3}
          placeholder="Flat 12B, Lake View Apartments, 4th Cross"
          value={addressLine}
          onChange={(e) => setAddressLine(e.target.value)}
        />
      </label>
      <ProfileFields value={profile} onChange={setProfile} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </button>
      <p className="text-center text-sm text-stone-500">
        Have an account?{' '}
        <Link className="text-brand-700 underline" href="/login">
          Log in
        </Link>
      </p>
    </form>
  );
}

/** Guest start: creates a throwaway account with the chosen profile, no email needed. */
export function GuestStart() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileFieldValues>(DEFAULT_PROFILE);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setError(undefined);
    const result = await postJson('/api/auth/demo', profile);
    setBusy(false);
    if (!result.ok) return setError(result.error ?? 'Could not start a guest session');
    router.push('/chat');
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      <ProfileFields value={profile} onChange={setProfile} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary" onClick={start} disabled={busy}>
        {busy ? 'Starting…' : 'Start ordering as a guest'}
      </button>
    </div>
  );
}
