import { redirect } from 'next/navigation';
import { NavBar } from '@/components/NavBar';
import { OrderTracker } from '@/components/chat/OrderTracker';
import { listOrders } from '@/lib/commerce/orders';
import { profileView } from '@/lib/commerce/profile';
import { getDb } from '@/lib/db/client';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function OrdersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const orders = await listOrders(await getDb(), user, 20);
  return (
    <>
      <NavBar profile={profileView(user)} />
      <main className="mx-auto max-w-3xl p-4">
        <h1 className="mb-4 text-lg font-semibold">Your orders</h1>
        {orders.length === 0 ? (
          <p className="card p-6 text-sm text-stone-500">No orders yet. Ask Genie for something!</p>
        ) : (
          <div className="grid gap-3">
            {orders.map((order) => (
              <OrderTracker key={order.order_id} initial={order} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
