import { createHash, randomBytes } from 'node:crypto';

// Crockford base32: no I, L, O or U, so ids are easy to read aloud.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Cryptographically random id of `length` base32 characters (5 bits each). */
export function randomId(length: number): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] & 31];
  return out;
}

export const newOrderId = () => `TWG-${randomId(8)}`;
/** 24 base32 chars = 120 bits: unguessable, so a confirmation id cannot be forged. */
export const newConfirmationId = () => `cnf_${randomId(24)}`;
export const newAckCode = () => `hv_${randomId(8)}`;

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Opaque secret token, e.g. `twg_<43 base64url chars>`. Only its SHA-256 is stored. */
export function newSecretToken(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString('base64url')}`;
}
