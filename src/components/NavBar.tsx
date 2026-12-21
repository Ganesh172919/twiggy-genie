'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ProfileView } from '@/lib/commerce/views';

const LINKS = [
  { href: '/chat', label: 'Genie' },
  { href: '/orders', label: 'Orders' },
  { href: '/profile', label: 'Profile & MCP' },
];

export function NavBar({ profile }: { profile: ProfileView }) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
        <Link href="/chat" className="flex items-center gap-2 font-semibold text-stone-900">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-500 text-white">T</span>
          <span>
            Twiggy <span className="text-brand-600">Genie</span>
          </span>
        </Link>
        <nav className="flex gap-1">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                pathname === link.href ? 'bg-brand-50 font-medium text-brand-700' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 text-xs text-stone-600 md:flex">
          <span className="chip">📍 {profile.locality}, {profile.city}</span>
          <span className="chip">{profile.diet_label}</span>
          <span className="chip">
            {profile.allergens.length ? `No ${profile.allergens.join(', ').replace(/_/g, ' ')}` : 'No allergens'}
          </span>
          <span className="chip">Budget ₹{profile.default_budget}</span>
        </div>
        <button onClick={logout} className="ml-auto text-sm text-stone-500 hover:text-stone-800 md:ml-2">
          Log out
        </button>
      </div>
    </header>
  );
}
