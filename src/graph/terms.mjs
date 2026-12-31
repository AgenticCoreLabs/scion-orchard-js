// The business words of the company, set against the store as it is: what a word means, which
// tables hold it, which code works it out, and whether its owner's check still holds.
// (truth/terms.mjs says how the page of a word is written; door/terms.mjs takes the check.)
//
//   term.list { line? }           every business word whose page the asker may read
//   term.show { line?, term }     one word: its meaning, its owner, its tables and code
//   termsOfChange(store, view, gate, change)   what a change did to the words: which checks it
//                                 ended, and by what
//   meaningNow(store, name)       is this word (or this table) checked now? For a playbook
//                                 whose phase waits for it (the hook of door/runs.mjs)
//
// It also puts the words into the context of a piece (the hook of graph/context.mjs), and
// tells the owner that a change made a check out of date (a notice).
//
// WHAT A CHECK COVERS. The word, its meaning, its owner, each table it names (all that the
// check of a table covers, graph/schema.mjs markOf: so also the query of a view) and each
// piece of code it names (its whole lines, from its decorators to its end). When one of them changes, the check is out of date by itself. White
// space in a piece of code does not count.
//
// A PAGE WITH A PROBLEM cannot be checked, and an earlier check of it does not hold: it names
// no owner or says no meaning, a table or a piece of code it names is not there, or two pages
// are about one word.
//
// WHO SEES WHAT. Whether a check holds is worked out from every file. What is shown is only
// what the asker may read: a word whose page they may not read is not there for them, and a
// table or code they may not read is said to be "not there, or not yours to read".

import crypto from 'node:crypto';
import { fail } from '../base/errors.mjs';
import { defineAsk } from '../door/asks.mjs';
import { couldRead } from '../door/reading.mjs';
import { setMeaningCheck } from '../door/runs.mjs';
import { grayOf } from '../truth/gray.mjs';
import { DAY_MS } from '../truth/ledger.mjs';
import { TO_KNOW_DAYS, registerNoticeSource } from '../truth/notices.mjs';
import { showPerson } from '../truth/persons.mjs';
import { checkRefName, readRef } from '../truth/refs.mjs';
import { registerOf } from '../truth/registry.mjs';
import { LINKS_MAX, TERMS_DIR, TERM_MAX, certifiedTerm, certifiedTerms, goodTerm, oneLine, termKey, termPages } from '../truth/terms.mjs';
import { ENTRIES_MAX, NOTICE_CHANGES, NOTICE_LINE, openGate } from './alerts.mjs';
import { graphFor, graphOf } from './build.mjs';
import { setContextTerms } from './context.mjs';
import { checkOf, checkText, gateOf, markOf, pastOf } from './schema.mjs';

const low = (s) => s.toLowerCase();
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sha = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

// ── the words at one state of the store ──────────────────────────────────────

// Reads the words at any change of the line of the view. What a content says is worked out
// once, so a walk over many changes costs little more than a look at the head.
//   at(root, extra?) -> Map key -> word. extra: paths that a change touched
//   word: { key, pages: [page], links: [{ kind: 'table' | 'code', name, mark, files: [{ path,
//          line }] }], problems: [text], mark: 64 hex signs, or null while there is a problem }
//   page (the first by path): what truth/terms.mjs reads
function wordsOver(store, view, past) {
  const texts = new Map(); // content id -> its text, or null
  const textOf = (hash) => {
    if (!texts.has(hash)) {
      let bytes = null;
      try {
        bytes = grayOf(store, hash) ? null : store.content.get(hash);
      } catch {
        bytes = null;
      }
      texts.set(hash, bytes ? Buffer.from(bytes).toString('utf8') : null);
    }
    return texts.get(hash);
  };
  const codeAt = (root, name) => {
    const cut = name.indexOf('::');
    const path = cut < 0 ? name : name.slice(0, cut);
    const e = store.trees.get(root, path);
    const text = e && typeof e.hash === 'string' && e.hash.startsWith('f_') ? textOf(e.hash) : null;
    if (text === null) return { mark: null, files: [] };
    if (cut < 0) return { mark: sha(oneLine(text)), files: [{ path, line: 1 }] };
    const qual = name.slice(cut + 2);
    const reading = past.reading(root, path);
    const piece = reading ? reading.pieces.find((p) => p.qual === qual) || reading.pieces.find((p) => p.qual === `#${qual}`) : null;
    if (!piece) return { mark: null, files: [] };
    // Whole lines, so that the Rust version has the same fingerprint.
    return { mark: sha(oneLine(text.split('\n').slice(piece.line - 1, piece.endLine).join('\n'))), files: [{ path, line: piece.line }] };
  };
  const solve = (root, key, pages, tables) => {
    const page = pages[0];
    const links = [];
    for (const name of page.tables.slice(0, LINKS_MAX)) {
      const t = tables().get(low(name));
      links.push({ kind: 'table', name: t ? t.name : name, mark: t ? markOf(t) : null, files: t ? t.files : [] });
    }
    for (const name of page.code.slice(0, LINKS_MAX)) links.push({ kind: 'code', name, ...codeAt(root, name) });
    const problems = [];
    if (!goodTerm(page.term)) problems.push(`the word has 1 to ${TERM_MAX} characters, and no comma or bracket`);
    if (pages.length > 1) problems.push('more than one page is about this word; keep one');
    if (!page.owner) problems.push('the page names no owner; add the key "owner" with the person who says what the word means');
    if (!page.meaning) problems.push('the page says no meaning; write it below the keys');
    if (page.tables.length > LINKS_MAX || page.code.length > LINKS_MAX) problems.push(`the page names more than ${LINKS_MAX} tables or pieces of code`);
    const whole = !problems.length && links.every((l) => l.mark);
    const lines = links.map((l) => `${l.kind} ${l.kind === 'table' ? low(l.name) : l.name} ${l.mark}`).sort(byText);
    return { key, pages, links, problems, mark: whole ? sha([`term ${termKey(page.term)}`, `= ${page.meaning}`, `owner ${page.owner}`, ...lines].join('\n')) : null };
  };
  return {
    at(root, extra = []) {
      const pages = new Map();
      for (const page of termPages(store, root, textOf)) pages.set(termKey(page.term), [...(pages.get(termKey(page.term)) || []), page]);
      let found = null;
      const tables = () => {
        found = found || past.tablesAt(root, extra);
        return found;
      };
      const out = new Map();
      for (const key of [...pages.keys()].sort(byText)) out.set(key, solve(root, key, pages.get(key), tables));
      return out;
    },
  };
}

const wordsNow = (store, view) => wordsOver(store, view, pastOf(store, view, openGate)).at(store.rootOf(view.head));

function checkOfWord(store, word) {
  const row = certifiedTerm(store, word.key);
  if (!row) return { checked: 'no', by: null, at: null };
  return { checked: word.mark !== null && row.mark === word.mark ? 'yes' : 'out of date', by: registerOf(store).personOf(row.who), at: row.at };
}

// The word as an asker sees it: { page, links: [{ kind, name, there, path, line }], problems,
// whole: true when they may read all that a check covers }. null: no page of it is theirs.
function seenBy(gate, word) {
  const page = word.pages.find((p) => gate.path(p.path));
  if (!page) return null;
  // (The links were read from the first page; a second page is a problem that is told.)
  const links = page !== word.pages[0] ? [] : word.links.map((l) => {
    const there = l.mark !== null && l.files.every((f) => gate.path(f.path));
    return { kind: l.kind, name: there ? l.name : (l.kind === 'table' ? page.tables : page.code).find((n) => low(n) === low(l.name)), there, path: there ? l.files[0].path : null, line: there ? l.files[0].line : null };
  });
  const problems = [...word.problems, ...links.filter((l) => !l.there).map((l) => `the ${l.kind === 'table' ? 'table' : 'code'} "${l.name}" is not there, or not yours to read`)];
  return { page, links, problems, whole: page === word.pages[0] && !problems.length };
}

// ── the asks ─────────────────────────────────────────────────────────────────

const lineOf = (args) => checkRefName(args.line === undefined || args.line === null ? 'main' : args.line);
const vouchedAs = (store, c) => ({ state: c.checked, by: c.by === null ? null : showPerson(store, c.by), at: c.at });

defineAsk('term.list', {
  run(ctx, args) {
    const view = graphFor(ctx, lineOf(args));
    const gate = gateOf(ctx);
    const terms = [];
    for (const word of wordsNow(ctx.store, view).values()) {
      const seen = seenBy(gate, word);
      if (seen) terms.push({ term: seen.page.term, owner: seen.page.owner, path: seen.page.path, meaning: seen.page.meaning, certified: checkOfWord(ctx.store, word).checked, problems: seen.problems });
    }
    return { line: view.line, terms };
  },
});

defineAsk('term.show', {
  run(ctx, args) {
    if (typeof args.term !== 'string' || !args.term.trim() || args.term.length > 400) fail('USAGE', 'name the business word, such as "active customer"');
    const view = graphFor(ctx, lineOf(args));
    const word = wordsNow(ctx.store, view).get(termKey(args.term));
    const seen = word ? seenBy(gateOf(ctx), word) : null;
    if (!seen) fail('UNKNOWN', `there is no business word "${args.term.slice(0, 120)}" on the line "${view.line}" that you may read (orchard term list)`);
    const { page, links, problems } = seen;
    return { line: view.line, term: page.term, owner: page.owner, path: page.path, meaning: page.meaning, links, problems, certified: vouchedAs(ctx.store, checkOfWord(ctx.store, word)), mark: seen.whole ? word.mark : null };
  },
});

// ── the words in the context of a piece (the hook of graph/context.mjs) ──────

const HEAD = '== what the business words mean ==\n';

setContextTerms(({ store, view, gate, tables, places, room }) => {
  const near = new Set([...tables.map((t) => `table ${low(t)}`), ...places.map((p) => `code ${p}`)]);
  const parts = [];
  const terms = [];
  let used = Buffer.byteLength(HEAD, 'utf8');
  let leftOut = 0;
  for (const word of wordsNow(store, view).values()) {
    const seen = seenBy(gate, word);
    if (!seen) continue;
    const { page } = seen;
    const links = seen.links.filter((l) => l.there);
    if (!near.has(`code ${page.path}`) && !links.some((l) => near.has(`${l.kind} ${l.kind === 'table' ? low(l.name) : l.name}`))) continue;
    const check = checkOfWord(store, word);
    const names = (kind) => links.filter((l) => l.kind === kind).map((l) => l.name);
    const where = [names('table').length ? `held in: ${names('table').join(', ')}` : '', names('code').length ? `worked out by: ${names('code').join(', ')}` : ''].filter(Boolean);
    // The meaning and its check are one block: no meaning is shown without its check.
    const text = `${page.term} (${page.path}, owner: ${page.owner || 'nobody'}): ${page.meaning || 'no meaning is written for it'}\n    ${checkText(check)}\n${where.length ? `    ${where.join('; ')}\n` : ''}`;
    const cost = Buffer.byteLength(text, 'utf8');
    if (used + cost > room) {
      leftOut += 1;
      continue;
    }
    parts.push(text);
    used += cost;
    terms.push({ term: page.term, owner: page.owner, path: page.path, meaning: page.meaning, tables: names('table'), code: names('code'), ...check });
  }
  if (!terms.length && !leftOut) return null;
  return { text: parts.length ? `${HEAD}${parts.join('')}` : '', terms, leftOut };
});

// ── what a change did to the words ───────────────────────────────────────────

// The words before a change and after it, or null when it touched none of them: no page, no
// file that says anything about a table, no code that a page names.
function wordsAround(store, words, past, c, may) {
  const roots = [c.parents[0] ? store.rootOf(c.parents[0]) : null, store.rootOf(c.id)];
  if (!roots.some((root) => root && store.trees.get(root, TERMS_DIR))) return null;
  const touched = c.entries.slice(0, ENTRIES_MAX).map((e) => e.path).filter(may);
  if (!touched.length) return null;
  const [before, after] = roots.map((root) => (root ? words.at(root, touched) : new Map()));
  const code = new Set([before, after].flatMap((m) => [...m.values()].flatMap((w) => w.pages[0].code.map((n) => n.split('::')[0]))));
  const near = touched.some((path) => path.startsWith(`${TERMS_DIR}/`) || code.has(path) || roots.some((root) => past.says(root, path)));
  return near ? { before, after } : null;
}

// What made the difference, in the words of the asker's own reading.
function causesOf(gate, b, a) {
  const out = [];
  const one = a.pages[0];
  const was = b.pages[0];
  if (was.meaning !== one.meaning) out.push('its meaning');
  if (was.owner !== one.owner) out.push('its owner');
  if (a.pages.length > 1 && b.pages.length === 1) out.push('a second page about it');
  let hidden = false;
  const marks = (w) => new Map(w.links.map((l) => [`${l.kind} ${low(l.name)}`, l]));
  const [before, after] = [marks(b), marks(a)];
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort(byText)) {
    const x = before.get(key);
    const y = after.get(key);
    if (x && y && x.mark === y.mark) continue;
    if ([x, y].every((l) => !l || l.files.every((f) => gate.path(f.path)))) out.push(`the ${(y || x).kind === 'table' ? 'table' : 'code'} ${(y || x).name}`);
    else hidden = true;
  }
  if (hidden) out.push('something you may not read');
  return out;
}

// [{ term, path, owner, before, after, gone, made, because, checked, by, at }]
//   before, after   the meaning on the page before the change and after it
//   made            true: its owner had checked it as it was, and this change ended that
//   because         what the change touched: 'its meaning', 'the table active_customers', …
//   checked, by, at the check as it stands now ('yes': its owner checked it again since)
// A word that nobody checked is told only when its meaning changed. The checked ones first.
export function termsOfChange(store, view, gate, changeId) {
  const c = store.change(changeId);
  if (!c) return [];
  const past = pastOf(store, view, openGate);
  const words = wordsOver(store, view, past);
  const around = wordsAround(store, words, past, c, () => true);
  if (!around) return [];
  let head = null;
  const out = [];
  for (const [key, b] of around.before) {
    const a = around.after.get(key) || null;
    if (a && a.mark !== null && a.mark === b.mark) continue;
    const row = certifiedTerm(store, key);
    const page = (a || b).pages[0];
    const was = b.pages[0];
    if (![page, was].every((p) => gate.path(p.path))) continue;
    if (!row && a && page.meaning === was.meaning) continue;
    const because = a ? causesOf(gate, b, a) : ['its page is gone'];
    if (!because.length) continue;
    head = head || words.at(store.rootOf(view.head));
    const now = head.get(key) || { key, mark: null };
    out.push({ term: page.term, path: page.path, owner: page.owner, before: was.meaning, after: a ? page.meaning : null, gone: !a, made: Boolean(row) && row.mark === b.mark, because, ...checkOfWord(store, now) });
  }
  return out.sort((x, y) => Number(y.made) - Number(x.made) || byText(termKey(x.term), termKey(y.term)));
}

// ── the notice for the person who checked a word ─────────────────────────────
//
// The same notice as for a table (graph/schema.mjs): what 'checked-meaning-changed', name
// "<node id>@<change id>" with the node of the page. No word, no path, no content in it.

const remembered = new WeakMap(); // store -> { key, rows }

function endedChecks(store, now) {
  const rows = certifiedTerms(store);
  const ref = rows.length ? readRef(store, NOTICE_LINE) : null;
  if (!ref || !ref.target) return [];
  const key = `${ref.target}\n${rows.map((r) => r.id).join('\n')}`;
  const memo = remembered.get(store);
  if (memo && memo.key === key) return memo.rows;
  const view = graphOf(store, NOTICE_LINE);
  const past = pastOf(store, view, openGate);
  const words = wordsOver(store, view, past);
  const register = registerOf(store);
  const head = words.at(store.rootOf(view.head));
  const open = new Map(rows.map((r) => [termKey(r.term), r]).filter(([name, r]) => !head.has(name) || head.get(name).mark !== r.mark));
  const out = [];
  let cur = view.head;
  for (let n = 0; open.size && cur && n < NOTICE_CHANGES; n += 1) {
    const c = store.change(cur);
    if (!c || now >= c.time + TO_KNOW_DAYS * DAY_MS) break;
    const around = wordsAround(store, words, past, c, () => true);
    for (const [name, r] of around ? [...open] : []) {
      const b = around.before.get(name);
      const a = around.after.get(name);
      if (!b || b.mark !== r.mark || (a && a.mark === r.mark)) continue;
      open.delete(name);
      const path = head.has(name) ? head.get(name).pages[0].path : r.path;
      out.push({ person: register.personOf(r.who), author: register.personOf(c.author), name: `${view.idAt(path, '') || r.id}@${c.id}`, date: c.time, point: { kind: 'file', id: path, pathOnly: true } });
    }
    cur = c.parents[0] || null;
  }
  remembered.set(store, { key, rows: out });
  return out;
}

registerNoticeSource('term-checks', (store, person, now) => {
  let rows;
  try {
    rows = endedChecks(store, now);
  } catch {
    // No graph can be read here: no notice, and the board is shown without it.
    return [];
  }
  return rows
    .filter((r) => r.person === person && r.author !== person && couldRead(store, person, r.point, now))
    .map((r) => ({ kind: 'to-know', what: 'checked-meaning-changed', name: r.name, date: r.date, ask: r.author ? [r.author] : [] }));
});

// ── what the phase of a playbook waits for (the hook of door/runs.mjs) ───────

// Is this meaning checked now, on the line main? { kind: 'term' | 'table', checked, by, at,
// owner }, or null when this store has neither a business word nor a table of that name. The
// state and the two people only: no meaning, no path.
export function meaningNow(store, name) {
  const ref = readRef(store, 'main');
  if (!ref || !ref.target) return null;
  const view = graphOf(store, 'main');
  const past = pastOf(store, view, openGate);
  const root = store.rootOf(view.head);
  const word = wordsOver(store, view, past).at(root).get(termKey(name));
  if (word) return { kind: 'term', ...checkOfWord(store, word), owner: word.pages[0].owner };
  const t = past.tablesAt(root).get(low(oneLine(name)));
  return t ? { kind: 'table', ...checkOf(store, t), owner: null } : null;
}

setMeaningCheck(meaningNow);
