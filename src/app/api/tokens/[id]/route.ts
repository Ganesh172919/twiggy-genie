import { revokeApiToken } from '@/lib/auth/tokens';
import { CommerceError } from '@/lib/commerce/errors';
import { withUser } from '@/lib/http';

export const runtime = 'nodejs';

export const DELETE = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  withUser(request, async ({ db, user }) => {
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new CommerceError('VALIDATION_ERROR', 'Invalid token id.');
    const revoked = await revokeApiToken(db, user.userId, id);
    if (!revoked) throw new CommerceError('VALIDATION_ERROR', 'Token not found or already revoked.', { status: 404 });
    return { revoked: true };
  });
