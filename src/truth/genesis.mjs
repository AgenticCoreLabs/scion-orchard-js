// The first record of a store ("genesis"): its name, its class, its first owner and the time.
// The id of the store is the hash of these bytes. It has a file of its own because both the
// store (store.mjs) and the check of a store (verify.mjs) read it.

import { decode, encode } from '../base/enc.mjs';
import { fail } from '../base/errors.mjs';
import { idOf } from '../base/hash.mjs';

export const STORE_FORMAT = 1;
export const CLASSES = Object.freeze(['code', 'internal', 'notes']);
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,99}$/;

export function encodeGenesis({ name, cls, owner, time, nonce }) {
  if (!(nonce instanceof Uint8Array) || nonce.length !== 16) fail('USAGE', 'the first record of a store needs 16 random bytes');
  if (typeof name !== 'string' || !NAME_RE.test(name)) fail('USAGE', 'a store name is 1 to 100 letters, digits, spaces, dots, dashes or underscores');
  if (!CLASSES.includes(cls)) fail('USAGE', `the class of a store is one of: ${CLASSES.join(', ')}`);
  if (!(owner instanceof Uint8Array) || owner.length !== 32) fail('USAGE', 'the owner of a store is a 32-byte public key');
  if (!Number.isSafeInteger(time) || time < 0) fail('USAGE', 'the time must be a whole number of milliseconds');
  const bytes = encode([STORE_FORMAT, name, cls, Buffer.from(owner), time, Buffer.from(nonce)]);
  return { id: idOf('record', bytes), bytes };
}

export function decodeGenesis(bytes) {
  const v = decode(bytes);
  if (!Array.isArray(v) || v.length !== 6) fail('DAMAGED', 'the first record of the store is not readable');
  if (v[0] > STORE_FORMAT) fail('BAD_FORMAT', `the store has format ${v[0]}; this program reads up to ${STORE_FORMAT}`);
  return { format: v[0], name: v[1], cls: v[2], owner: v[3], time: v[4], nonce: v[5] };
}
