// The door of the invites: a new person asks to join, and the owner or two admins say yes.
// What the records hold is in truth/invites.mjs.
//
// THE RULES AND THE CODE THAT HOLDS EACH
//   1 An invite gives no access:       no key is registered before invite-approve.
//   2 It works once, and for a time:   the state of truth/invites.mjs (used, ended, expired),
//                                      asked for in every act below.
//   3 The private key never travels:   join-ask holds public halves and signatures only.
//   4 The asker holds both keys:       openJoin verifies the key of the invite AND the new
//                                      key over the same bytes.
//   5 The first request of an invite stands; another key is refused, so what an approver
//     looked at is what they approve:  join-ask.
//   6 One admin alone lets nobody in:  the key event of invite-approve is judged by the key
//                                      register (truth/registry.mjs), as every key event.
//   7 All or nothing:                  the key, the builder and the end of the invite are
//                                      written in one step (commit).

import { encode, decode } from '../base/enc.mjs';
import { fail } from '../base/errors.mjs';
import { idFromBytes } from '../base/hash.mjs';
import { INVITE_MAX_MS, INVITE_MIN_MS, inviteOf, invitesOf } from '../truth/invites.mjs';
import { keyIdOf, verifySignature } from '../truth/keys.mjs';
import { idOut, wordIn } from '../truth/ledger.mjs';
import { builderOf, isPerson, ownerPersonOf, personWordOf, teamOf } from '../truth/people.mjs';
import { registerOf } from '../truth/registry.mjs';
import { actInside, defineAct } from './acts.mjs';
import { defineAsk } from './asks.mjs';
import { keyEvent } from './door.mjs';
import { eventOf } from './handover.mjs';
import { REQUEST_FORMAT } from './request.mjs';

const LOG = 'invites';
const ALL = Object.freeze(['owner', 'auditor', 'admins']);

const top = (ctx) => ctx.who.id === ctx.register.owner || ctx.who.roles.includes('admin');
const listOf = (v) => (v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]);

// The key event that lets the new person in: a key of a person, with no role and no right.
// Its label is not a name.
export const newKeyBody = (publicKey) => ({ key: Buffer.from(publicKey), name: 'key', kind: 'person', person: personWordOf(keyIdOf(publicKey)), roles: [], rights: [], vault: null });

function openInvite(ctx, bytes, want) {
  const id = idOut(bytes, 'record', 'the invite');
  const i = inviteOf(ctx.store, id, ctx.now);
  if (!i) fail('UNKNOWN', `there is no invite ${id} in this store`);
  if (!want.includes(i.state)) {
    const says = { open: 'nobody has asked to join with this invite yet', asked: 'a request to join with this invite waits already', used: 'this invite was used; it works once', ended: 'this invite was taken back', expired: 'the time of this invite is over' };
    fail('STALE', `${says[i.state]}${['used', 'ended', 'expired'].includes(i.state) ? '; make a new one (orchard invite create)' : ''}`);
  }
  return i;
}

defineAct('invite-create', {
  log: LOG,
  fields: ['invite', 'until', 'fn', 'team', 'manager', 'why'],
  by: 'person',
  admin: 'invite-create',
  run(ctx) {
    if (!top(ctx)) fail('NOT_ALLOWED', 'an invite is made by the owner or an admin');
    const p = ctx.payload;
    if (!(p.invite instanceof Uint8Array) || p.invite.length !== 32) fail('USAGE', 'an invite is named by its 32-byte public key');
    const left = Number.isSafeInteger(p.until) ? p.until - ctx.now : 0;
    if (left < INVITE_MIN_MS / 2 || left > INVITE_MAX_MS + INVITE_MIN_MS) fail('USAGE', 'an invite stands from 5 minutes to 7 days');
    if (p.fn !== null && p.fn !== undefined) wordIn(p.fn, 'the function');
    const teams = listOf(p.team);
    if (teams.length > 20) fail('USAGE', 'at most 20 teams at a time');
    for (const t of teams) if (!teamOf(ctx.store, wordIn(t, 'a team'))) fail('UNKNOWN', `there is no team "${t}"; make it first (orchard team add)`);
    if (p.manager !== null && p.manager !== undefined) {
      if (!isPerson(p.manager)) fail('USAGE', 'the manager is a person word, such as p-7f3a9c21e0');
      const m = builderOf(ctx.store, p.manager);
      if (p.manager !== ownerPersonOf(ctx.store) && (!m || m.off)) fail('UNKNOWN', `the manager "${p.manager}" is not a builder who is switched on`);
    }
    if (p.why !== null && p.why !== undefined) ctx.contentId(p.why, 'the reason');
    return { result: { invite: ctx.id, until: p.until, fn: p.fn ?? null, teams, manager: p.manager ?? null }, about: { invite: ctx.id, until: p.until } };
  },
});

defineAct('invite-end', {
  log: LOG,
  fields: ['invite', 'why'],
  by: 'person',
  admin: 'invite-end',
  run(ctx) {
    if (!top(ctx)) fail('NOT_ALLOWED', 'an invite is taken back by the owner or an admin');
    const i = openInvite(ctx, ctx.payload.invite, ['open', 'asked']);
    if (ctx.payload.why !== null && ctx.payload.why !== undefined) ctx.contentId(ctx.payload.why, 'the reason');
    return { result: { invite: i.id }, about: { invite: i.id } };
  },
});

// The one request that comes from keys the store does not know yet. It is opened here: it
// proves both keys and nothing more, and all it may do is wait.
function openJoin(store, request, kind) {
  if (request.body.length > 1024 || request.sigs.length !== 2) fail('USAGE', 'the join request is not readable; copy it again, whole');
  let v;
  try {
    v = decode(request.body);
  } catch {
    fail('USAGE', 'the join request is not readable; copy it again, whole');
  }
  const p = Array.isArray(v) && v.length === 4 ? v[3] : null;
  if (!p || v[0] !== REQUEST_FORMAT || v[1] !== kind || Object.keys(p).sort().join() !== 'at,invite,key' || !(p.key instanceof Uint8Array) || p.key.length !== 32 || !encode(v).equals(Buffer.from(request.body))) fail('USAGE', 'the join request is not readable; copy it again, whole');
  if (idFromBytes(v[2], 'record') !== store.id) fail('NOT_ALLOWED', 'the request was made for another store');
  const i = inviteOf(store, idOut(p.invite, 'record', 'the invite'), 0);
  if (!i) fail('UNKNOWN', 'this store knows no such invite');
  for (const pub of [i.invite, p.key]) {
    const sig = request.sigs.find(([id]) => id === keyIdOf(pub));
    if (!sig || !verifySignature(pub, request.body, sig[1])) fail('BAD_SIGNATURE', 'the request is not signed by the key of the invite and by the new key; run orchard join again');
  }
  const key = keyIdOf(p.key);
  return { payload: p, who: { id: key, name: 'a new person', kind: 'person', roles: [], rights: [], person: personWordOf(key) }, signers: [key], register: registerOf(store) };
}

defineAct('join-ask', {
  log: LOG,
  fields: ['invite', 'key'],
  by: 'any',
  open: openJoin,
  // Made at home and carried by hand, so its own time is the time of the invite.
  untimed: true,
  run(ctx) {
    const i = openInvite(ctx, ctx.payload.invite, ['open', 'asked']);
    const key = ctx.who.id;
    if (i.ask) fail('EXISTS', keyIdOf(i.ask.key) === key ? 'this request waits already; an admin says yes to it' : 'somebody has asked to join with this invite already, with another key. If that was not you, tell the person who invited you: they take the invite back and make a new one');
    if (ctx.register.get(key)) fail('EXISTS', 'this key is registered in the store already');
    return { result: { invite: i.id, key, person: personWordOf(key) } };
  },
});

defineAct('invite-approve', {
  log: LOG,
  fields: ['invite', 'ask', 'event', 'builder'],
  by: 'person',
  admin: 'invite-approve',
  run(ctx) {
    if (!top(ctx)) fail('NOT_ALLOWED', 'a new person is let in by the owner, or by two admins together');
    const i = openInvite(ctx, ctx.payload.invite, ['asked']);
    if (idOut(ctx.payload.ask, 'record', 'the join request') !== i.ask.id) fail('STALE', 'the join request is another one than the one you looked at; look again (orchard invite list)');
    const b = ctx.payload.builder;
    const pair = (s) => Array.isArray(s) && s.length === 2 && s[0] instanceof Uint8Array && s[1] instanceof Uint8Array;
    if (!Array.isArray(b) || b.length !== 2 || !(b[0] instanceof Uint8Array) || !Array.isArray(b[1]) || !b[1].every(pair)) fail('USAGE', 'the request carries the signed record of the new builder ("builder")');
    const request = { body: b[0], sigs: b[1].map(([id, sig]) => [idOut(id, 'key', 'a key of the record'), sig]) };
    const key = keyIdOf(i.ask.key);
    return {
      about: { invite: i.id, key },
      alerts: [{ kind: 'invite-approve', to: [...ALL], key }],
      result: (made) => ({ invite: i.id, key, person: made.person, applied: made.applied, change: made.change, deciders: made.deciders, card: made.card, fn: made.fn, teams: made.teams, manager: made.manager }),
      commit(write) {
        let made;
        keyEvent(ctx.store, eventOf(ctx, 'add', newKeyBody(i.ask.key)), ctx.now, () => {
          made = actInside(ctx.store, 'builder-add', request, ctx.now, (p) => {
            const same = idOut(p.key, 'key', 'the key') === key && (p.fn ?? null) === i.fn && listOf(p.team).slice().sort().join() === i.teams.slice().sort().join() && (p.manager ?? null) === i.manager;
            if (!same) fail('USAGE', 'the record of the new builder is not what the invite says');
          });
          write();
        });
        return made;
      },
    };
  },
});

defineAsk('invite.list', {
  run(ctx, args) {
    const k = ctx.who;
    if (k.kind !== 'person' || (k.id !== ctx.register.owner && !k.roles.includes('admin') && !k.roles.includes('auditor'))) fail('NOT_ALLOWED', 'the invites are shown to the owner, the admins and the auditor');
    ctx.read({ kind: 'log', id: LOG });
    const rows = invitesOf(ctx.store, ctx.now).filter((i) => args.all || i.state === 'open' || i.state === 'asked');
    return { invites: rows.map((i) => ({ invite: i.id, state: i.state, until: i.until, fn: i.fn, teams: i.teams, manager: i.manager, by: ctx.register.personOf(i.who), at: i.at, ask: i.ask ? i.ask.id : null, key: i.ask ? keyIdOf(i.ask.key) : null, public: i.ask ? i.ask.key.toString('hex') : null })) };
  },
});
