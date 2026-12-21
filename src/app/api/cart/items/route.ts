import { z } from 'zod';
import { addToCart } from '@/lib/commerce/cart';
import { readJson, withUser } from '@/lib/http';

export const runtime = 'nodejs';

const AddInput = z.object({
  dish_id: z.string().min(1).max(10),
  quantity: z.number().int().min(1).max(20).default(1),
  replace_cart: z.boolean().default(false),
});

export const POST = (request: Request) =>
  withUser(request, async ({ db, user }) => {
    const input = AddInput.parse(await readJson(request, 4 * 1024));
    return addToCart(db, user, { dishId: input.dish_id, quantity: input.quantity, replaceCart: input.replace_cart });
  });
