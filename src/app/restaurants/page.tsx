import { redirect } from 'next/navigation';
import { NavBar } from '@/components/NavBar';
import { BrowseApp } from '@/components/BrowseApp';
import { getCartView } from '@/lib/commerce/cart';
import { searchRestaurants } from '@/lib/commerce/catalog';
import { profileView } from '@/lib/commerce/profile';
import { getDb } from '@/lib/db/client';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function RestaurantsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const db = await getDb();
  const [initialSearch, initialCart] = await Promise.all([
    searchRestaurants(db, user, { limit: 20 }),
    getCartView(db, user),
  ]);
  return (
    <>
      <NavBar profile={profileView(user)} />
      <BrowseApp initialSearch={initialSearch} initialCart={initialCart} />
    </>
  );
}
