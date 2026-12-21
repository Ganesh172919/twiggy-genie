import { z } from 'zod';
import { previewOrder } from '@/lib/commerce/checkout';
import { readJson, withUser } from '@/lib/http';

export const runtime = 'nodejs';

const PreviewInput = z.object({ max_total_inr: z.number().int().positive().optional() });

export const POST = (request: Request) =>
  withUser(request, async ({ db, user }) => {
    const input = PreviewInput.parse(await readJson(request, 1024));
    return previewOrder(db, user, { maxTotalInr: input.max_total_inr });
  });
