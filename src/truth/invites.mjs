// Invites: how a new person gets into a store without sending a key to anybody.
// This file reads and judges; the door writes (door/invites.mjs).
//
// The records (log "invites"), all in the form of a signed request (door/request.mjs):
//   invite-create  { invite, until, fn, team, manager, why }   the owner or an admin.
//                  invite: 32 bytes, the public half of a key pair made for this one invite.
//                  The private half is in the token, which goes to the new person alone; the
//                  store never holds it. The invite gives no access to anything.
//   join-ask       { invite, key }   sent by the new person, signed by TWO keys: the key of
//                  the invite (they hold the token) and their own new key (they hold its
//                  private half). invite: the id of the record "invite-create". One per invite.
//   invite-approve { invite, ask, event, builder }   the owner, or two admins together
//   invite-end     { invite, why }   the owner or an admin
//
// The two texts that people pass on:
//   the token    orchard-invite-<base64url of encode([1, store id, invite id, seed, until])>
//   the request  orchard-join-<base64url of encode([body, [[key id, signature], …]])>
//
// No record holds a name or an e-mail address: they go into the person card, which can be
// taken out (truth/card.mjs).

import { createPrivateKey } from 'node:crypto';
import { decode, encode } from '../base/enc.mjs';
import { fail } from '../base/errors.mjs';
import { idFromBytes, idToBytes } from '../base/hash.mjs';
import { signerOf } from './keys.mjs';
import { ledgerMemory, safeId } from './ledger.mjs';

export const INVITE_MIN_MS = 5 * 60 * 1000;
export const INVITE_MAX_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN = 'orchard-invite-';
const REQUEST = 'orchard-join-';
const MAX_WORDS = 4096;
// The fixed first bytes of a private Ed25519 key in its standard form (RFC 8410).
const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');

// The signer that a token holds.
export function inviteSigner(seed) {
  if (!(seed instanceof Uint8Array) || seed.length !== 32) fail('USAGE', 'this invite token is not readable; ask for it again');
  return signerOf(createPrivateKey({ key: Buffer.concat([PKCS8, seed]), format: 'der', type: 'pkcs8' }));
}

function opened(text, head, what) {
  const word = typeof text === 'string' ? text.trim() : '';
  if (!word.startsWith(head) || word.length > MAX_WORDS || !/^[A-Za-z0-9_-]+$/.test(word)) fail('USAGE', `this is not ${what}: it starts with "${head}" and is copied whole, in one piece`);
  try {
    const v = decode(Buffer.from(word.slice(head.length), 'base64url'));
    if (Array.isArray(v)) return v;
  } catch {
    // told below
  }
  return fail('USAGE', `${what} is not readable; copy it again, whole`);
}

export const encodeToken = ({ store, invite, seed, until }) => TOKEN + encode([1, idToBytes(store, 'record'), idToBytes(invite, 'record'), Buffer.from(seed), until]).toString('base64url');

export function decodeToken(text) {
  const v = opened(text, TOKEN, 'an invite token');
  if (v.length !== 5 || v[0] !== 1 || !Number.isSafeInteger(v[4])) fail('USAGE', 'this invite token is not readable by this version of Orchard');
  const [store, invite] = [safeId(v[1], 'record'), safeId(v[2], 'record')];
  if (!store || !invite) fail('USAGE', 'this invite token is not readable; copy it again, whole');
  return { store, invite, signer: inviteSigner(v[3]), until: v[4] };
}

export const encodeJoin = (request) => REQUEST + encode([request.body, request.sigs.map(([id, sig]) => [idToBytes(id, 'key'), Buffer.from(sig)])]).toString('base64url');

export function decodeJoin(text) {
  const [body, sigs] = opened(text, REQUEST, 'a join request');
  const pair = (s) => Array.isArray(s) && s.length === 2 && safeId(s[0], 'key') && s[1] instanceof Uint8Array;
  if (!(body instanceof Uint8Array) || !Array.isArray(sigs) || sigs.length !== 2 || !sigs.every(pair)) fail('USAGE', 'the join request is not readable; copy it again, whole');
  return { body, sigs: sigs.map(([id, sig]) => [idFromBytes(id, 'key'), sig]) };
}

const words = (v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string');

const stateOf = ledgerMemory(
  'invites',
  () => new Map(),
  (state, e) => {
    const p = e.payload;
    if (e.kind === 'invite-create') {
      if (!(p.invite instanceof Uint8Array) || p.invite.length !== 32 || !Number.isSafeInteger(p.until)) return;
      state.set(e.id, { id: e.id, invite: Buffer.from(p.invite), until: p.until, fn: p.fn ?? null, teams: words(p.team), manager: p.manager ?? null, who: e.who, at: e.at, ask: null, end: null });
      return;
    }
    const i = state.get(safeId(p.invite, 'record'));
    if (!i || i.end) return;
    if (e.kind === 'join-ask' && !i.ask && p.key instanceof Uint8Array && p.key.length === 32) i.ask = { id: e.id, key: Buffer.from(p.key), at: e.time };
    else if (e.kind === 'invite-approve') i.end = { state: 'used', who: e.who, at: e.at };
    else if (e.kind === 'invite-end') i.end = { state: 'ended', who: e.who, at: e.at };
  },
);

// state: open (nobody joined yet), asked (a join request waits for a yes), used, ended,
// expired (its time is over; a request that waited then is over too).
function view(i, now) {
  if (!i) return null;
  const state = i.end ? i.end.state : now >= i.until ? 'expired' : i.ask ? 'asked' : 'open';
  return { ...i, teams: [...i.teams], ask: i.ask && { ...i.ask }, end: i.end && { ...i.end }, state };
}

export const inviteOf = (store, id, now) => (store.records.head('invites').seq ? view(stateOf(store).get(id), now) : null);
export const invitesOf = (store, now) => (store.records.head('invites').seq ? [...stateOf(store).values()].map((i) => view(i, now)) : []);
