import { z } from 'zod';
import { updateCartItem } from '@/lib/commerce/cart';
import { readJson, withUser } from '@/lib/http';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ dishId: string }> };

const UpdateInput = z.object({ quantity: z.number().int().min(0).max(20) });

export const PATCH = (request: Request, { params }: Ctx) =>
  withUser(request, async ({ db, user }) => {
    const { dishId } = await params;
    const { quantity } = UpdateInput.parse(await readJson(request, 1024));
    return updateCartItem(db, user, { dishId, quantity });
  });

export const DELETE = (request: Request, { params }: Ctx) =>
  withUser(request, async ({ db, user }) => {
    const { dishId } = await params;
    return updateCartItem(db, user, { dishId, quantity: 0 });
  });
