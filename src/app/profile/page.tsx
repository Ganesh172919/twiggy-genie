import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { McpConnect } from '@/components/McpConnect';
import { NavBar } from '@/components/NavBar';
import { ProfileEditor } from '@/components/ProfileEditor';
import { listApiTokens } from '@/lib/auth/tokens';
import { profileView } from '@/lib/commerce/profile';
import { getDb } from '@/lib/db/client';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const db = await getDb();
  const tokens = await listApiTokens(db, user.userId);
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const mcpUrl = `${host.startsWith('localhost') ? 'http' : 'https'}://${host}/mcp`;
  const profile = profileView(user);

  return (
    <>
      <NavBar profile={profile} />
      <main className="mx-auto grid max-w-6xl gap-6 p-4 lg:grid-cols-2">
        <section className="card p-6">
          <h1 className="mb-4 text-lg font-semibold">Profile</h1>
          <ProfileEditor profile={profile} />
        </section>
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold">Connect an AI assistant (MCP)</h2>
          <McpConnect
            mcpUrl={mcpUrl}
            initialTokens={tokens.map((t) => ({
              id: t.id,
              prefix: t.prefix,
              label: t.label,
              createdAt: t.createdAt.toISOString(),
              expiresAt: t.expiresAt.toISOString(),
              lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
              revokedAt: t.revokedAt?.toISOString() ?? null,
            }))}
          />
        </section>
      </main>
    </>
  );
}
