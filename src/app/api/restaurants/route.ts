import { z } from 'zod';
import { searchRestaurants } from '@/lib/commerce/catalog';
import { withUser } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const positiveInt = z.coerce.number().int().positive().optional();
const SearchQuery = z.object({
  query: z.string().max(120).optional(),
  cuisine: z.string().max(40).optional(),
  veg: z.enum(['true', 'false']).optional(),
  diet: z.string().max(20).optional(),
  max_price: positiveInt,
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_eta: positiveInt,
  min_spice: z.coerce.number().int().min(0).max(5).optional(),
  max_spice: z.coerce.number().int().min(0).max(5).optional(),
  avoid: z.string().max(200).optional(),
  include_closed: z.enum(['true', 'false']).optional(),
  sort: z.enum(['relevance', 'rating', 'eta', 'price']).optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

/** GET /api/restaurants?query=biryani&veg=true&max_price=300&max_eta=30&avoid=peanut */
export const GET = (request: Request) =>
  withUser(request, async ({ db, user }) => {
    const q = SearchQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    return searchRestaurants(db, user, {
      query: q.query,
      cuisine: q.cuisine,
      diet: q.diet ?? (q.veg === 'true' ? 'veg' : undefined),
      maxPrice: q.max_price,
      minRating: q.min_rating,
      maxEtaMinutes: q.max_eta,
      minSpiceLevel: q.min_spice,
      maxSpiceLevel: q.max_spice,
      avoidAllergens: q.avoid?.split(',').filter(Boolean),
      includeClosed: q.include_closed === 'true',
      sortBy: q.sort,
      limit: q.limit,
    });
  });
