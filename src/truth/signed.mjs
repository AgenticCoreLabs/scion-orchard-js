// The signature of a change, and of a move of a line. This file only reads and judges.
//
// Whoever offers a change signs a request at the door: encode([1, kind, store id, payload])
// (door/request.mjs). The signature is kept in the change itself (extra "s"), so it stands
// under the id of the change and goes wherever the change goes:
//
//   s = [signature, line, kind, rest, packet or null]
//     kind    "propose", or "revise" when a proposal was changed before it landed
//     rest    what the request held beside the packet: the typed reason of a break-glass
//             change; the proposal and the time of a revise
//     packet  the packet that was signed, when the change does not give it again: it was put
//             onto a newer head of its line, or it names its packet for another reason
//             (extra "p"). Otherwise null, and the packet is worked out from the change.
//
// So the bytes that were signed can always be put together again, and the signature is checked
// against the key of the author in the register, by "verify" and by a server that takes a push.
// What the door adds is not signed by the author: the time of the landing and the approvals
// (each vote is signed by its voter).

import { encode } from '../base/enc.mjs';
import { OrchardError } from '../base/errors.mjs';
import { idOf, idToBytes } from '../base/hash.mjs';
import { verifySignature } from './keys.mjs';
import { merge3 } from './merge3.mjs';
import { decodePacket, encodePacket, packetOfChange } from './proposals.mjs';

const REQUEST_FORMAT = 1; // of door/request.mjs, which makes the same bytes

const requestBytes = (storeId, kind, payload) => encode([REQUEST_FORMAT, kind, idToBytes(storeId, 'record'), payload]);

// The extra "s" of a change that lands. packet: what was signed; offer: { sig, kind, rest }.
export function signatureFor(packet, offer, keepPacket) {
  return [Buffer.from(offer.sig), packet.ref, offer.kind, offer.rest, keepPacket ? encodePacket(packet).bytes : null];
}

function signedBy(register, keyId, bytes, sig) {
  const key = keyId ? register.get(keyId) : null;
  return Boolean(key) && sig instanceof Uint8Array && verifySignature(key.publicKey, bytes, sig);
}

// Did this key sign this packet, in the way `offer` says?
export function packetSigned(storeId, register, keyId, offer, packet) {
  return packet instanceof Uint8Array && signedBy(register, keyId, requestBytes(storeId, offer.kind, { ...offer.rest, packet: Buffer.from(packet) }), offer.sig);
}

// Did the person a move names sign it? from: where the line was.
export function moveSigned(storeId, register, m, from) {
  const payload = { ref: m.ref, expect: from ? idToBytes(from, 'change') : null, ...(m.at === null ? {} : { at: m.at }) };
  return signedBy(register, m.who, requestBytes(storeId, m.kind, payload), m.sig);
}

const same = (x, y) => (!x && !y) || Boolean(x && y && x.hash === y.hash && x.mode === y.mode);

// A change that was put onto a newer head holds what its author signed, and nothing else: a
// file that only the author changed is the author's; a file that both sides changed is the
// clean merge of the two. (A file that is left out keeps the version of the line, which the
// door does when the line has the work already, or its conflict was solved there.)
// Returns { problem: words or null, unread: true when a merge could not be made again }.
function rebasedProblem(store, change, packet, solved) {
  const file = (id, path) => {
    const e = id ? store.trees.get(store.rootOf(id), path) : null;
    return e && e.mode !== 'dir' ? { mode: e.mode, hash: e.hash } : null;
  };
  const side = (e) => (e && e.hash ? { mode: e.mode || 'file', hash: e.hash } : null);
  const landed = new Map(change.entries.map((e) => [e.path, side(e)]));
  let unread = false;
  for (const e of packet.entries) {
    const t = side(e);
    const b = file(packet.base, e.path);
    const o = file(change.parents[0], e.path);
    if (!landed.has(e.path)) {
      if (same(o, b) && !same(t, o) && solved && !solved.has(`${packet.ref}\n${e.path}`)) return { problem: `leaves out "${e.path}", which its author signed` };
      continue;
    }
    const got = landed.get(e.path);
    landed.delete(e.path);
    if (same(o, b) && same(got, t)) continue;
    const other = { problem: `holds another version of "${e.path}" than its author signed` };
    if (same(o, b) || !got || !t || !o) return other;
    const mode = b && t.mode === b.mode ? o.mode : t.mode;
    if (got.mode !== mode) return other;
    if (t.hash === o.hash) {
      if (got.hash !== o.hash) return other;
      continue;
    }
    const need = [b, o, t].filter(Boolean).map((x) => x.hash);
    if (need.some((id) => store.content.state(id) !== 'present')) {
      unread = true;
      continue;
    }
    const m = merge3(b ? store.content.get(b.hash) : null, store.content.get(o.hash), store.content.get(t.hash));
    if (!m.clean || idOf('content', m.bytes) !== got.hash) return other;
  }
  for (const path of landed.keys()) return { problem: `changes "${path}", which its author did not sign` };
  return { problem: null, unread };
}

// Is this change signed by its author, for exactly what it does?
//   yes: vote id -> the packet that got this yes
//   solved: "<line>\n<file>" of each conflict that was solved on its line
// (both from the log of the proposals; what is left out is not looked at)
// Returns { problem: words or null, unread? }. The words follow "the change c_...".
export function signatureProblem(store, register, change, { yes = null, solved = null } = {}) {
  const no = (problem) => ({ problem });
  if (!change.extra.s) return no('carries no signature of its author');
  const [sig, ref, kind, rest, kept] = change.extra.s;
  if ((kept === null) !== (change.extra.p === undefined)) return no('does not hold its signed packet in the one form');
  let packet;
  let bytes;
  try {
    bytes = kept === null ? packetOfChange(store.id, ref, change).bytes : kept;
    packet = decodePacket(bytes);
  } catch (err) {
    if (!(err instanceof OrchardError)) throw err;
    return no(`holds a signed packet that is not readable: ${err.message}`);
  }
  if (!packetSigned(store.id, register, change.author, { sig, kind, rest }, bytes)) return no('is not signed by the key it names as its author');
  if (yes && (change.extra.a || []).some((id) => yes.get(id) !== packet.id)) return no('names an approval that is no yes to it');
  if (kept === null) return { problem: null };

  // What was signed and what landed, part by part.
  if (packet.id !== change.extra.p || packet.storeId !== store.id || packet.ref !== ref || packet.author !== change.author || packet.reason !== change.reason) return no('is another change than the one its author signed');
  const { m: more = [], ...signedExtra } = packet.extra;
  const { p, o, a, s, ...extra } = change.extra;
  if (!encode(plain(signedExtra)).equals(encode(plain(extra)))) return no('says other things of itself than its author signed');
  const parents = packet.base ? [packet.base, ...more] : [];
  const asSigned = o === undefined && change.parents.length === parents.length && change.parents.every((id, i) => id === parents[i]);
  if (asSigned) {
    const entries = encodePacket({ ...packet, entries: change.entries }).bytes;
    return entries.equals(bytes) ? { problem: null } : no('changes other files than its author signed');
  }
  if ((o ?? null) !== packet.base || change.parents.length !== 1 || more.length || extra.g !== undefined || extra.k !== undefined) return no('stands on another change than its author signed');
  return rebasedProblem(store, change, packet, solved);
}

const plain = (extra) => (extra.g ? { ...extra, g: idToBytes(extra.g, 'content') } : extra);
