import { z } from 'zod';
import { getMenu } from '@/lib/commerce/catalog';
import { withUser } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MenuQuery = z.object({
  max_price: z.coerce.number().int().positive().optional(),
  min_spice: z.coerce.number().int().min(0).max(5).optional(),
  max_spice: z.coerce.number().int().min(0).max(5).optional(),
  include_incompatible: z.enum(['true', 'false']).optional(),
});

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  withUser(request, async ({ db, user }) => {
    const { id } = await params;
    const q = MenuQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    return getMenu(db, user, id, {
      maxPrice: q.max_price,
      minSpiceLevel: q.min_spice,
      maxSpiceLevel: q.max_spice,
      includeIncompatible: q.include_incompatible === 'true',
    });
  });
