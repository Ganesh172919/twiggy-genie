/** Read-only credential diagnostics. Never sends inference or prints secrets/account identities. */
import './load-env';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

const providers = ['gemini', 'groq', 'openrouter', 'xai', 'together', 'fireworks'] as const;
type Provider = typeof providers[number];
const inventorySchema = z.record(z.enum(providers), z.array(z.string().min(1).refine((s) => !/[\r\n]/.test(s))));
const endpoints: Record<Provider, string> = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite',
  groq: 'https://api.groq.com/openai/v1/models',
  openrouter: 'https://openrouter.ai/api/v1/key',
  xai: 'https://api.x.ai/v1/me',
  together: 'https://api.together.ai/v3/whoami',
  fireworks: 'https://api.fireworks.ai/v1/accounts/fireworks/models',
};
const envNames: Record<Provider, string[]> = {
  gemini: ['GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_API_KEY'],
  groq: ['GROQ_API_KEY'], openrouter: ['OPENROUTER_API_KEY'],
  xai: ['XAI_API_KEY'], together: ['TOGETHER_API_KEY'], fireworks: ['FIREWORKS_API_KEY'],
};

async function main() {
  let privateInventory: Partial<Record<Provider, string[]>> = {};
  try {
    const parsed = inventorySchema.safeParse(JSON.parse(await readFile('.data/provider-keys.json', 'utf8')));
    if (!parsed.success) throw new Error('Invalid private provider inventory; values were not logged.');
    privateInventory = parsed.data;
  } catch (error) {
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  const groups = providers.map((provider) => ({ provider, keys: [...new Set([
    ...(privateInventory[provider] ?? []),
    ...envNames[provider].map((name) => process.env[name]).filter((value): value is string => Boolean(value)),
  ])] }));
  const results = (await Promise.allSettled(groups.map(async ({ provider, keys }) => {
    const rows = [];
    for (let i = 0; i < keys.length; i++) {
      const label = `${provider}-${i + 1}`;
      try {
        const response = await fetch(endpoints[provider], {
          headers: provider === 'gemini' ? { 'x-goog-api-key': keys[i] } : { Authorization: `Bearer ${keys[i]}` },
          signal: AbortSignal.timeout(20_000), redirect: 'error',
        });
        await response.body?.cancel();
        rows.push({ provider, label, status: response.status, authenticated: response.ok });
      } catch {
        rows.push({ provider, label, status: 'network_error', authenticated: false });
      }
    }
    return rows;
  }))).flatMap((r) => {
    if (r.status === 'rejected') throw new Error('Credential diagnostics failed; details withheld to protect secrets.');
    return r.value;
  });
  const report = { run_at: new Date().toISOString(), scope: 'Read-only authentication checks, not inference or billing verification', results };
  for (const row of results) console.log(`${row.label}: HTTP ${row.status} — ${row.authenticated ? 'authentication accepted' : 'not accepted / unavailable'}`);
  console.log(`${results.filter((r) => r.authenticated).length}/${results.length} credentials accepted. No inference requests sent.`);
  if (process.argv.includes('--write-report')) {
    const dir = path.join(process.cwd(), 'evals/results');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'provider-auth-latest.json'), JSON.stringify(report, null, 2) + '\n');
    const md = [
      '# Provider credential checks', '', `Run: ${report.run_at}`, '', report.scope + '.', '',
      'Only HTTP status and ordinal labels are saved. No key fragments, account identities or balances are included.', '',
      '| Credential label | HTTP status | Authentication |', '| --- | --- | --- |',
      ...results.map((r) => `| ${r.label} | ${r.status} | ${r.authenticated ? 'accepted' : 'not accepted / unavailable'} |`), '',
      'A successful metadata request does not prove free inference quota, tool quality or future availability.',
      'The active production model remains Gemini 3.5 Flash Lite. Paid-only providers are not enabled automatically.', '',
    ].join('\n');
    await writeFile(path.join(dir, 'provider-auth-latest.md'), md);
  }
}

main().catch(() => { console.error('Provider check failed; inspect the private configuration locally. No secret values were logged.'); process.exitCode = 1; });
