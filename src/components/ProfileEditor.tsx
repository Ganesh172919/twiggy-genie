'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { City } from '@/lib/domain/constants';
import type { ProfileView } from '@/lib/commerce/views';
import { api, errorMessage, jsonBody } from '@/lib/client-api';
import { ProfileFields, type ProfileFieldValues } from './ProfileFields';

export function ProfileEditor({ profile }: { profile: ProfileView }) {
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [addressLine, setAddressLine] = useState(profile.address_line);
  const [fields, setFields] = useState<ProfileFieldValues>({
    city: profile.city as City,
    locality: profile.locality,
    diet: profile.diet,
    allergens: profile.allergens,
    budget: profile.default_budget,
  });
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(undefined);
    try {
      await api('/api/me', jsonBody('PATCH', { name, address_line: addressLine, ...fields }));
      setMessage({ ok: true, text: 'Saved. Genie and the MCP tools use the new profile right away.' });
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="label">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          <span className="label">Email</span>
          <input className="input" value={profile.email ?? `${profile.account_type} account`} disabled />
        </label>
      </div>
      <label>
        <span className="label">Delivery address (only you can change it; agents can't)</span>
        <input className="input" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} />
      </label>
      <ProfileFields value={fields} onChange={setFields} />
      {message && <p className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</p>}
      <button className="btn-primary" disabled={busy}>
        {busy ? 'Saving…' : 'Save profile'}
      </button>
    </form>
  );
}
