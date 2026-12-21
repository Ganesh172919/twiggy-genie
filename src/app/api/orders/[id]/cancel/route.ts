import { z } from 'zod';
import { cancelOrder } from '@/lib/commerce/orders';
import { readJson, withUser } from '@/lib/http';

export const runtime = 'nodejs';

const CancelInput = z.object({ reason: z.string().max(200).optional() });

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  withUser(request, async ({ db, user }) => {
    const { id } = await params;
    const { reason } = CancelInput.parse(await readJson(request, 1024));
    return cancelOrder(db, user, id, reason);
  });
