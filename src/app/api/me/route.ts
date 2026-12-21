import { getUsuals, profileView, updateProfile } from '@/lib/commerce/profile';
import { readJson, withUser } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) =>
  withUser(request, async ({ db, user }) => ({
    profile: profileView(user),
    usual_orders: await getUsuals(db, user.userId),
  }));

export const PATCH = (request: Request) =>
  withUser(request, async ({ db, user }) => ({
    profile: profileView(await updateProfile(db, user.userId, await readJson(request, 16 * 1024))),
  }));
