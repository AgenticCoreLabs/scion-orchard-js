// The business words of the company: "active customer", and what it means here. This file
// reads the pages and the checks; the door writes a check (door/terms.mjs), and
// graph/terms.mjs says what a check covers and whether it still holds.
//
// A PAGE FOR EACH WORD. A business word has one page: a Markdown file under the folder
// terms/ at the top of the store (terms/active-customer.md, or terms/finance/…). It is a file
// like every other, so its history, the votes on a change and the rights on a folder are the
// ones the store has already. At its top stand the keys, between two "---" lines:
//
//   term    the word as people say it
//   owner   the person (their person word) who says what it means, and the only one who may
//           check it
//   tables  the tables and views that hold it (a list, or names with commas between them)
//   code    the pieces of code that work it out, as PATH::NAME or PATH. Code that only uses
//           the word is not named: the graph knows who uses a table
//
// The meaning is the text below the keys, up to the next heading (a title over it is
// skipped). What stands under a later heading is a note, and no part of the meaning. A file
// of the folder with no key "term" is no page of a word and is left alone.
//
//   readTermPage(text)            -> { term, owner, tables, code, meaning } | null
//   termPages(store, root, textOf) -> [{ path, hash, …the page }]   by path
//   termKey(name)                 -> the word as it is looked up: small letters, single spaces
//
// THE CHECK, a record of the log "schema" (beside the checks of the tables, truth/schema.mjs):
//   term-certify { term, path, mark, yes, why }
//     mark   32 bytes: the hash of what was checked (graph/terms.mjs, markOfTerm)
//     yes    true: its owner checked it and it is right; false: that word is taken back
//   certifiedTerm(store, name)    -> { id, term, path, mark, who, at, why } | null
//   certifiedTerms(store)         -> [the same]

import { ledgerMemory } from './ledger.mjs';
import { readTop } from './register.mjs';

export const TERM_CERTIFY = 'term-certify';
export const TERMS_DIR = 'terms';
export const TERM_MAX = 200; // characters of a word
export const LINKS_MAX = 50; // tables, and pieces of code, of one page
const PAGES_MAX = 2000;

const SPACE = /[ \t\r\n\f\v]+/g;
export const oneLine = (text) => String(text).replace(SPACE, ' ').replace(/^ | $/g, '');
export const termKey = (name) => oneLine(name).toLowerCase();
// A word can be named in a list, so it holds no comma and no bracket.
export const goodTerm = (name) => name.length > 0 && name.length <= TERM_MAX && !/[,[\]\x00-\x1f\x7f]/.test(name);

function namesIn(v) {
  if (v === undefined || v === null) return [];
  const out = [];
  for (const raw of Array.isArray(v) ? v : String(v).split(',')) {
    const name = oneLine(raw);
    if (name && !out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}

export function readTermPage(text) {
  const keys = readTop(text);
  if (!keys || !keys.has('term')) return null;
  const one = (key) => (typeof keys.get(key) === 'string' ? oneLine(keys.get(key)) : '');
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const said = [];
  let title = false;
  for (const raw of lines.slice(lines.findIndex((l, i) => i > 0 && l.trim() === '---') + 1)) {
    if (/^ {0,3}#{1,6}([ \t]|$)/.test(raw)) {
      if (said.length || title) break;
      title = true;
    } else if (oneLine(raw)) said.push(raw);
  }
  return { term: one('term'), owner: one('owner') || null, tables: namesIn(keys.get('tables')), code: namesIn(keys.get('code')), meaning: oneLine(said.join(' ')) || null };
}

// textOf(hash) -> the text of a content, or null when it may not be shown or is no text.
export function termPages(store, root, textOf) {
  if (!root || !store.trees.get(root, TERMS_DIR)) return [];
  const out = [];
  for (const f of store.trees.list(root, TERMS_DIR)) {
    if (!f.path.endsWith('.md') || typeof f.hash !== 'string' || !f.hash.startsWith('f_')) continue;
    const text = textOf(f.hash);
    const page = text === null ? null : readTermPage(text);
    if (page) out.push({ path: f.path, hash: f.hash, ...page });
    if (out.length >= PAGES_MAX) break;
  }
  return out;
}

const stateOf = ledgerMemory(
  'schema',
  () => ({ terms: new Map() }),
  (state, e) => {
    if (e.kind !== TERM_CERTIFY) return;
    const p = e.payload;
    if (typeof p.term !== 'string' || typeof p.path !== 'string' || typeof p.yes !== 'boolean' || !(p.mark instanceof Uint8Array)) return;
    if (!p.yes) state.terms.delete(termKey(p.term));
    else state.terms.set(termKey(p.term), { id: e.id, term: p.term, path: p.path, mark: Buffer.from(p.mark).toString('hex'), who: e.who, at: e.at, why: p.why instanceof Uint8Array ? Buffer.from(p.why) : null });
  },
);

export function certifiedTerm(store, name) {
  if (store.records.head('schema').seq === 0) return null;
  const row = stateOf(store).terms.get(termKey(name));
  return row ? { ...row } : null;
}

export function certifiedTerms(store) {
  if (store.records.head('schema').seq === 0) return [];
  return [...stateOf(store).terms.values()].map((row) => ({ ...row }));
}
