import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/AuthForms';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getSessionUser()) redirect('/chat');
  return (
    <main className="mx-auto grid min-h-full max-w-md content-center px-4 py-12">
      <Link href="/" className="mb-6 text-center text-xl font-semibold">
        Twiggy <span className="text-brand-600">Genie</span>
      </Link>
      <div className="card p-6">
        <h1 className="mb-4 text-lg font-semibold">Log in</h1>
        <LoginForm />
      </div>
    </main>
  );
}
