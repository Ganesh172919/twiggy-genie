import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { GuestStart } from '@/components/AuthForms';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function Home() {
  if (await getSessionUser()) redirect('/chat');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const origin = `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="mb-10 flex items-center justify-between">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-white">T</span>
          Twiggy <span className="text-brand-600">Genie</span>
        </div>
        <div className="flex gap-2">
          <Link className="btn-secondary" href="/login">
            Log in
          </Link>
          <Link className="btn-primary" href="/signup">
            Sign up
          </Link>
        </div>
      </header>

      <section className="grid items-start gap-10 lg:grid-cols-2">
        <div>
          <h1 className="text-4xl font-bold leading-tight text-stone-900">
            “Something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian.”
          </h1>
          <p className="mt-4 text-lg text-stone-600">
            Genie finds it, builds the cart, shows you a preview and orders only when you say yes. Allergies, diet and the
            ₹2,000 double-check are enforced by the server, not just the prompt.
          </p>
          <ul className="mt-6 grid gap-2 text-sm text-stone-600">
            <li>🍛 120 restaurants and 3,000 dishes across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune</li>
            <li>🧩 The same tools as an MCP server: use Twiggy from Claude, Cursor or the MCP Inspector</li>
            <li>📦 Live order tracking: placed → accepted → preparing → out for delivery → delivered</li>
            <li>🎙 Voice and Hinglish: “kuch teekha chahiye, ₹300 ke andar”</li>
          </ul>
        </div>
        <div className="card p-6">
          <h2 className="mb-1 text-lg font-semibold">Try it now as a guest</h2>
          <p className="mb-4 text-sm text-stone-500">Pick a city, diet and allergies. No email needed.</p>
          <GuestStart />
        </div>
      </section>

      <section className="card mt-12 p-6">
        <h2 className="text-lg font-semibold">Connect an AI assistant (MCP)</h2>
        <p className="mt-1 text-sm text-stone-600">
          Twiggy's MCP server speaks Streamable HTTP at <code className="rounded bg-stone-100 px-1">{origin}/mcp</code> with one
          bearer token per user. Sign in and open <b>Profile &amp; MCP</b> to create a token, or get a test token for a fresh
          user:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-stone-900 p-4 text-xs text-stone-100">
{`curl -X POST ${origin}/api/eval/token \\
  -H "content-type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`}
        </pre>
      </section>

      <footer className="mt-10 text-center text-xs text-stone-400">
        Built for India AI Open, Round 2 · written by a student together with an AI coding assistant
      </footer>
    </main>
  );
}
