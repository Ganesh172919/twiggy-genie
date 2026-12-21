import { redirect } from 'next/navigation';
import { ChatApp } from '@/components/chat/ChatApp';
import { NavBar } from '@/components/NavBar';
import { isModelConfigured } from '@/lib/agent/model';
import { getCartView } from '@/lib/commerce/cart';
import { getUsuals, profileView } from '@/lib/commerce/profile';
import { getDb } from '@/lib/db/client';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ChatPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const db = await getDb();
  const [usuals, cart] = await Promise.all([getUsuals(db, user.userId), getCartView(db, user)]);
  const profile = profileView(user);
  return (
    <>
      <NavBar profile={profile} />
      <ChatApp profile={profile} usuals={usuals} initialCart={cart} genieReady={isModelConfigured()} />
    </>
  );
}
