import { z } from 'zod';
import { placeOrder } from '@/lib/commerce/checkout';
import { listOrders } from '@/lib/commerce/orders';
import { json, readJson, withUser } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) =>
  withUser(request, async ({ db, user }) => ({ orders: await listOrders(db, user, 20) }));

const PlaceInput = z.object({
  confirmation_id: z.string().min(1).max(64),
  high_value_ack_code: z.string().max(32).optional(),
});

/** Places an order. Like the MCP tool, it needs a confirmation id from POST /api/orders/preview. */
export const POST = (request: Request) =>
  withUser(request, async ({ db, user }) => {
    const input = PlaceInput.parse(await readJson(request, 1024));
    const result = await placeOrder(db, user, {
      confirmationId: input.confirmation_id,
      highValueAckCode: input.high_value_ack_code,
      channel: 'api',
    });
    return json(result, result.status === 'placed' ? 201 : 202);
  });
