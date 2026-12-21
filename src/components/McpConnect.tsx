'use client';

import { useState } from 'react';

interface TokenRow {
  id: string;
  prefix: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

function snippets(mcpUrl: string, token: string) {
  return [
    {
      name: 'Cursor (~/.cursor/mcp.json)',
      code: JSON.stringify(
        { mcpServers: { twiggy: { url: mcpUrl, headers: { Authorization: `Bearer ${token}` } } } },
        null,
        2,
      ),
    },
    {
      name: 'Claude Desktop (claude_desktop_config.json, via mcp-remote)',
      code: JSON.stringify(
        {
          mcpServers: {
            twiggy: {
              command: 'npx',
              args: ['-y', 'mcp-remote', mcpUrl, '--header', 'Authorization:${TWIGGY_AUTH}'],
              env: { TWIGGY_AUTH: `Bearer ${token}` },
            },
          },
        },
        null,
        2,
      ),
    },
    {
      name: 'Claude Code',
      code: `claude mcp add --transport http twiggy ${mcpUrl} --header "Authorization: Bearer ${token}"`,
    },
    {
      name: 'MCP Inspector',
      code: `npx @modelcontextprotocol/inspector\n# Transport: Streamable HTTP · URL: ${mcpUrl}\n# Authentication: Bearer token = ${token}`,
    },
  ];
}

/** Lets a user create bearer tokens for MCP clients and shows ready-to-paste configs. */
export function McpConnect({ initialTokens, mcpUrl }: { initialTokens: TokenRow[]; mcpUrl: string }) {
  const [tokens, setTokens] = useState(initialTokens);
  const [label, setLabel] = useState('Claude Desktop');
  const [created, setCreated] = useState<string>();
  const [error, setError] = useState<string>();

  async function reload() {
    const response = await fetch('/api/tokens');
    if (response.ok) setTokens((await response.json()).tokens);
  }

  async function create() {
    setError(undefined);
    const response = await fetch('/api/tokens', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label }),
    });
    const data = await response.json();
    if (!response.ok) return setError(data?.error?.message ?? 'Could not create a token');
    setCreated(data.token);
    await reload();
  }

  async function revoke(id: string) {
    await fetch(`/api/tokens/${id}`, { method: 'DELETE' });
    await reload();
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-stone-600">
        Endpoint: <code className="rounded bg-stone-100 px-1">{mcpUrl}</code> (Streamable HTTP). Each token acts as you:
        your diet, allergens, address and orders.
      </p>
      <div className="flex gap-2">
        <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Token name" />
        <button className="btn-primary shrink-0" onClick={create}>
          Create token
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {created && (
        <div className="grid gap-3 rounded-xl border border-green-200 bg-green-50 p-3">
          <div className="text-sm font-medium text-green-800">Copy this token now. It won't be shown again.</div>
          <code className="break-all rounded bg-white p-2 text-xs">{created}</code>
          {snippets(mcpUrl, created).map((s) => (
            <div key={s.name}>
              <div className="label">{s.name}</div>
              <pre className="overflow-x-auto rounded-lg bg-stone-900 p-3 text-xs text-stone-100">{s.code}</pre>
            </div>
          ))}
        </div>
      )}
      <ul className="divide-y divide-stone-100 text-sm">
        {tokens.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-2">
            <code className="text-xs">{t.prefix}…</code>
            <span className="flex-1">{t.label}</span>
            <span className="text-xs text-stone-400">
              {t.revokedAt
                ? 'revoked'
                : `expires ${new Date(t.expiresAt).toLocaleDateString('en-IN')}${t.lastUsedAt ? ` · used ${new Date(t.lastUsedAt).toLocaleDateString('en-IN')}` : ''}`}
            </span>
            {!t.revokedAt && (
              <button className="text-xs text-red-600 hover:underline" onClick={() => revoke(t.id)}>
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
