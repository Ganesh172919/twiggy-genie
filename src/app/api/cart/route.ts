import { clearCart, getCartView } from '@/lib/commerce/cart';
import { withUser } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) => withUser(request, ({ db, user }) => getCartView(db, user));
export const DELETE = (request: Request) => withUser(request, ({ db, user }) => clearCart(db, user));
