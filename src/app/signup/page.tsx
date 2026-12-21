import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SignupForm } from '@/components/AuthForms';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function SignupPage() {
  if (await getSessionUser()) redirect('/chat');
  return (
    <main className="mx-auto grid min-h-full max-w-xl content-center px-4 py-12">
      <Link href="/" className="mb-6 text-center text-xl font-semibold">
        Twiggy <span className="text-brand-600">Genie</span>
      </Link>
      <div className="card p-6">
        <h1 className="mb-1 text-lg font-semibold">Create your account</h1>
        <p className="mb-4 text-sm text-stone-500">
          Genie uses your diet, allergies and budget on every order. The server enforces them too.
        </p>
        <SignupForm />
      </div>
    </main>
  );
}
