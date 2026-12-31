// The commands of joining and leaving:
//   invite create|list|approve|end   a new person is invited and let in
//   join TOKEN                       the new person makes their own key and asks to be let in
//   offboard PERSON                  a leaver: everything they could do ends, in one command
//
// door/invites.mjs says what holds the rules. A name and an e-mail address are typed only on
// "invite approve"; they go into the person card.

import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { OrchardError, fail } from '../../base/errors.mjs';
import { idToBytes } from '../../base/hash.mjs';
import { keyEvent } from '../../door/door.mjs';
import { hide } from '../../door/gray.mjs';
import { eventSigs } from '../../door/handover.mjs';
import { newKeyBody } from '../../door/invites.mjs';
import { makeKeyEvent, makeRequest, requestId } from '../../door/request.mjs';
import { callServer } from '../../server/client.mjs';
import { answer } from '../../server/table.mjs';
import { grantsOf } from '../../truth/actors.mjs';
import { decodeJoin, decodeToken, encodeJoin, encodeToken, inviteSigner } from '../../truth/invites.mjs';
import { generateKey, keyFileOf, saveKeyFile } from '../../truth/keys.mjs';
import { HR_RIGHT, builderOf } from '../../truth/people.mjs';
import { registerOf } from '../../truth/registry.mjs';
import { lockKeyFile } from '../key-acl.mjs';
import { ALSO, REASON, WHO, arg, idBytes, opt, table, textId } from './kit.mjs';
import { cardId } from './people.mjs';
import { serverOf } from './server.mjs';

export const GROUP = { name: 'joining', title: 'Joining and leaving the company' };
const ROW = { group: 'joining', store: 'write', key: true };
const INVITE = arg('invite', 'the id of the invite (r_…), as "orchard invite list" shows it');
const PERSONAL = 1; // the priority of a hide (door/gray.mjs)
const list = (l) => (l && l.length ? l.join(', ') : '-');
const until = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
// What two people read to each other to know that they mean the same key.
const checkCode = (key) => key.slice(2, 14).replace(/(.{4})(?=.)/g, '$1-');

function lengthOf(text) {
  const m = /^(\d{1,5})(m|h|d)$/.exec(text || '24h');
  if (!m) fail('USAGE', 'the time of an invite is a number with m, h or d, such as 30m, 24h or 7d');
  return Number(m[1]) * { m: 60000, h: 3600000, d: 86400000 }[m[2]];
}

// The new person's own key file: made here, or the one an earlier try made.
function ownKey(env, name) {
  const file = keyFileOf(env.keysDir, name);
  if (fs.existsSync(file)) return { signer: env.signerOf(name), file, made: false };
  const { privateKey, signer } = generateKey();
  saveKeyFile(env.keysDir, name, privateKey, { passphrase: env.passphrase || undefined });
  if (env.platform === 'win32') lockKeyFile(file, { systemRoot: env.systemRoot });
  return { signer, file, made: true };
}

// One line added to the list of logins that are refused (server/auth.mjs reads it again as
// soon as it changed).
function refuseLogin(env, file, subject) {
  if (/[\r\n]/.test(subject) || subject.length > 400) fail('USAGE', 'the login name is one line');
  const full = path.resolve(env.cwd, file);
  const before = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
  const line = `sub:${subject}`;
  if (/^\s*[[{]/.test(before)) {
    const v = JSON.parse(before);
    const rows = Array.isArray(v) ? v : (v.revoked ||= []);
    if (!rows.includes(line)) rows.push(line);
    fs.writeFileSync(full, `${JSON.stringify(v, null, 2)}\n`);
  } else if (!before.split(/\r?\n/).includes(line)) fs.appendFileSync(full, `${before && !before.endsWith('\n') ? '\n' : ''}${line}\n`);
}

export const ROWS = [
  {
    ...ROW,
    name: 'invite create',
    summary: 'Invite a new person. The token it prints goes to that person alone; it works once, for a limited time, and gives no access by itself.',
    who: WHO.ownerOrAdmin,
    args: [],
    options: [
      opt('team', 'text', 'the team the person will be in; several with commas between them'),
      opt('function', 'text', 'the function of the person, a short word such as eng'),
      opt('manager', 'text', 'the person word of their manager'),
      opt('ttl', 'text', 'how long the invite is good: 30m, 24h or 7d (default 24h, at most 7d)'),
      REASON,
    ],
    run(input, env) {
      const seed = randomBytes(32);
      const end = env.now + lengthOf(input.ttl);
      const why = input.reason ? textId(env, input.reason, 'the reason', { min: 3 }) : null;
      const teams = [...new Set((input.team || '').split(',').map((t) => t.trim()).filter(Boolean))].sort();
      const d = env.act('invite-create', { invite: Buffer.from(inviteSigner(seed).publicKey), until: end, fn: input.function ?? null, team: teams, manager: input.manager ?? null, why });
      return { ...d, token: encodeToken({ store: env.store.id, invite: d.invite, seed, until: end }) };
    },
    text: (d) =>
      [`Made the invite ${d.invite}. It is good until ${until(d.until)}, once.`, 'Send this to the new person, and to nobody else. It is shown only now:', `  orchard join ${d.token}`, 'It gives no access. When they have asked to join, say yes with:', `  orchard invite approve ${d.invite} --name "their name"`].join('\n'),
  },
  {
    ...ROW,
    name: 'invite list',
    summary: 'See the invites that stand, and who has asked to join.',
    who: 'the owner, an admin or the auditor',
    args: [],
    options: [opt('all', 'flag', 'also the invites that were used, taken back or ran out')],
    run: (input, env) => env.ask('invite.list', input.all ? { all: true } : {}),
    text: (d) => (d.invites.length ? table(['invite', 'state', 'good until', 'function', 'teams', 'manager', 'check code'], d.invites.map((i) => [i.invite, i.state, until(i.until), i.fn ?? '-', list(i.teams), i.manager ?? '-', i.key ? checkCode(i.key) : '-'])).join('\n') : 'No invite stands.'),
  },
  {
    ...ROW,
    name: 'invite approve',
    summary: 'Let a person in who asked to join: their key is registered, they become a builder with the team, function and manager of the invite, and the invite is used up. All in one step.',
    who: 'the owner, or two different admins together (--also)',
    args: [INVITE],
    options: [
      opt('join-request', 'text', 'the join request, when the person sent it to you by hand (orchard-join-…)'),
      opt('name', 'text', 'the name of the person, kept only in the person card (never in a signed record)'),
      opt('email', 'text', 'the e-mail address, kept only in the person card'),
      opt('handle', 'text', 'a handle in chat or on a code host, kept only in the person card'),
      REASON,
      ALSO,
    ],
    run(input, env) {
      const invite = idBytes(input.invite, 'record', 'the id of an invite');
      const find = () => env.ask('invite.list', { all: true }).invites.find((x) => x.invite === input.invite);
      let i = find();
      if (!i) fail('UNKNOWN', `there is no invite ${input.invite} in this store`);
      if (input['join-request']) {
        const request = decodeJoin(input['join-request']);
        if (i.ask !== requestId(request)) answer(env.store, 'act', request, env.now);
        i = find();
      }
      if (i.state === 'open') fail('WAITS', 'nobody has asked to join with this invite yet. If the person sent you a join request by hand, give it: --join-request orchard-join-…');
      if (i.state !== 'asked') fail('STALE', `this invite is ${i.state}; make a new one (orchard invite create)`);
      const signers = [env.needSigner(), ...(input.also || []).map((n) => env.signerOf(n))];
      const event = eventSigs(makeKeyEvent(env.store, signers, 'add', newKeyBody(Buffer.from(i.public, 'hex')), env.now));
      const card = cardId(env, input);
      const why = textId(env, input.reason || 'joined with an invite', 'the reason', { min: 3 });
      const as = signers[0].keyId === registerOf(env.store).owner ? 'owner' : 'admin';
      const b = makeRequest(signers, 'builder-add', env.store.id, { key: idToBytes(i.key, 'key'), card, fn: i.fn, team: i.teams, manager: i.manager, as, why, at: env.now });
      return env.act('invite-approve', { invite, ask: idToBytes(i.ask, 'record'), event, builder: [b.body, b.sigs.map(([id, sig]) => [idToBytes(id, 'key'), Buffer.from(sig)])] }, { also: input.also || [] });
    },
    text: (d) =>
      [`${d.person} is in${d.card ? ', with a person card' : ''}. Check code of their key: ${checkCode(d.key)}.`, d.applied ? `Function: ${d.fn ?? '-'}; teams: ${list(d.teams)}; manager: ${d.manager ?? 'the top of the tree'}.` : `The function, team and manager wait for an approval (${d.change}); may decide: ${list(d.deciders)}.`].join('\n'),
  },
  {
    ...ROW,
    name: 'invite end',
    summary: 'Take an invite back, so that nobody can join with it.',
    who: WHO.ownerOrAdmin,
    args: [INVITE],
    options: [REASON],
    run: (input, env) => env.act('invite-end', { invite: idBytes(input.invite, 'record', 'the id of an invite'), why: input.reason ? textId(env, input.reason, 'the reason', { min: 3 }) : null }),
    text: (d) => `The invite ${d.invite} was taken back.`,
  },
  {
    name: 'join',
    group: 'joining',
    summary: 'Join a company with the invite token you were sent: your own key is made on this computer and stays here, and a request to let you in is sent, or printed for you to pass on.',
    who: 'the person who was invited',
    store: 'none',
    key: false,
    args: [arg('token', 'the token, orchard-invite-…')],
    options: [opt('as', 'text', 'the name of your new key file (default: me)'), opt('server', 'text', 'the address or the short name of the server of the company; without it the request is printed'), opt('pin', 'text', 'for an https address given directly: the fingerprint of the server\'s certificate')],
    run(input, env) {
      const t = decodeToken(input.token);
      if (env.now >= t.until) fail('STALE', 'the time of this invite is over; ask for a new one');
      const remote = input.server ? serverOf(input.server, env, input.pin) : null;
      const { signer, file, made } = ownKey(env, input.as || 'me');
      const request = makeRequest([signer, t.signer], 'join-ask', t.store, { invite: idToBytes(t.invite, 'record'), key: Buffer.from(signer.publicKey), at: env.now });
      if (remote) callServer(remote, { store: t.store, op: 'act', arg: request });
      return { store: t.store, invite: t.invite, key: signer.keyId, file, made, locked: made ? Boolean(env.passphrase) : null, sent: Boolean(remote), request: remote ? null : encodeJoin(request) };
    },
    text: (d) =>
      [
        `${d.made ? 'Made your key' : 'Used your key'}: ${d.file}. It stays on this computer; never send it to anybody.`,
        ...(d.locked === false ? ['It is not locked with a passphrase. To lock a key, set ORCHARD_KEY_PASSPHRASE before you make it.'] : []),
        d.sent ? 'Your request to join was sent. You can work as soon as an admin has said yes.' : `Send this request to the person who invited you. It holds no secret:\n  ${d.request}`,
        `Your check code: ${checkCode(d.key)}. The person who lets you in sees the same code.`,
      ].join('\n'),
  },
  {
    ...ROW,
    name: 'offboard',
    summary: 'A person leaves: they are switched off at once, then their keys are revoked and the grants of their AI actors ended. Safe to run again. Made for people and for an HR system alike (--json).',
    who: 'the owner, an admin, or a holder of the right hr (who switches off, and cannot revoke keys)',
    args: [arg('person', 'the person word of the leaver')],
    options: [
      { ...REASON, need: true },
      opt('login', 'text', 'the login name of the person at your sign-in service (the "sub" of their tokens): it is refused from now on. Needs --denylist or ORCHARD_JTI_DENYLIST_FILE'),
      opt('denylist', 'path', 'the file of refused logins that your server reads'),
      opt('redact-card', 'flag', 'also hide the person card (name, e-mail) now; an act of an admin. Everything else of the person is taken out with "person forget"'),
      ALSO,
    ],
    run(input, env) {
      const { person } = input;
      const me = registerOf(env.store).live(env.needSigner().keyId);
      if (me.kind !== 'person' || !(me.roles.some((r) => r === 'owner' || r === 'admin') || me.rights.includes(HR_RIGHT))) fail('NOT_ALLOWED', 'a person is taken out by the owner, an admin or a holder of the right hr');
      const why = textId(env, input.reason, 'the reason', { min: 3 });
      const denylist = input.denylist || env.vars.denylist;
      if (input.login && !denylist) fail('USAGE', 'say where the refused logins are kept: --denylist FILE (or set ORCHARD_JTI_DENYLIST_FILE)');
      const also = { also: input.also || [] };
      const keysOf = () => registerOf(env.store).list().filter((k) => k.person === person && !k.revoked);
      const b = builderOf(env.store, person);
      if (!b && !keysOf().length) fail('UNKNOWN', `there is no person "${person}" in this store`);
      if (keysOf().some((k) => k.id === registerOf(env.store).owner)) fail('NOT_ALLOWED', 'the owner is not switched off: the store is handed over first (orchard key handover)');
      const out = { person, off: false, alreadyOff: Boolean(b && b.off), keys: [], grants: [], login: null, card: 'kept', left: [] };
      // The first step alone ends every access: each key of the person, and of their AI
      // actors, is refused from then on. What follows cleans up, and may be run again.
      if (b && !b.off) env.act('builder-off', { person, why }, also);
      out.off = Boolean(b);
      if (input.login) {
        refuseLogin(env, denylist, input.login);
        out.login = 'refused';
      }
      const attempt = (what, id, fn, next) => {
        try {
          fn();
          return true;
        } catch (err) {
          if (!(err instanceof OrchardError) || err.code === 'FAULT') throw err;
          out.left.push({ what, id, code: err.code, next });
          return false;
        }
      };
      const signers = [env.needSigner(), ...also.also.map((n) => env.signerOf(n))];
      const keys = keysOf();
      for (const k of keys.filter((x) => x.kind === 'actor')) {
        for (const g of grantsOf(env.store, k.id, env.now).filter((x) => x.live)) if (attempt('grant', g.id, () => env.act('grant-end', { grant: idToBytes(g.id, 'record') }), `orchard grant end ${g.id}`)) out.grants.push(g.id);
      }
      for (const k of keys) {
        const ok = attempt('key', k.id, () => keyEvent(env.store, makeKeyEvent(env.store, signers, 'revoke', { id: k.id, why: 'the person left' }, env.now), env.now), `the owner, or two admins together: orchard key revoke ${k.id} --why "the person left"`);
        if (ok) out.keys.push(k.id);
      }
      const card = input['redact-card'] && b ? b.card : null;
      if (card) {
        const gone = env.store.content.state(card) !== 'present';
        const cover = () => gone || hide(env.store, makeRequest(signers[0], 'hide', env.store.id, { content: idToBytes(card, 'content'), why: 'the person left the company', priority: PERSONAL, at: env.now }), env.now);
        if (attempt('card', card, cover, `an admin: orchard hide ${card} --reason "the person left the company"`)) out.card = 'hidden';
      }
      return { ...out, complete: !out.left.length };
    },
    text: (d) =>
      [
        d.off ? `${d.person} ${d.alreadyOff ? 'was switched off already' : 'is switched off'}: every key of theirs is refused.` : `${d.person} is no builder; their keys are looked at.`,
        `Keys revoked: ${d.keys.length}. Grants of AI actors ended: ${d.grants.length}.${d.login ? ' Their login is refused.' : ''}${d.card === 'hidden' ? ' Their person card is hidden.' : ''}`,
        ...(d.left.length ? ['Still to do:', ...d.left.map((x) => `  ${x.what} ${x.id} (${x.code}): ${x.next}`)] : []),
      ].join('\n'),
  },
];
