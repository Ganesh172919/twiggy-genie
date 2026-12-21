import { trackOrder } from '@/lib/commerce/orders';
import { withUser } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  withUser(request, async ({ db, user }) => trackOrder(db, user, (await params).id));
