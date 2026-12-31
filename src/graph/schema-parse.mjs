// What a database file (.sql) says: its tables and views, their columns and keys, how the
// tables hang together, and the business words written beside them.
//
//   parseSchema(text) -> { tables, others, defs, stopped }
//     table   { name, kind: 'table' | 'view', pos, end, columns, key, foreign, sources,
//               meaning, metrics, here }
//               key      [column names] of the primary key
//               foreign  [{ columns, table, to: [column names], pos }]
//               sources  [{ name, pos }]   the tables a view reads
//               query    the text a view is made by, without comments and spacing, or ''
//               metrics  [{ name, formula, pos }]
//               here     false when this file only adds to the table (ALTER TABLE ... ADD)
//     column  { name, type, pos, end, required, unique, meaning, personal }
//     others  [{ pos, end }]   the statements that read or write tables (graph links only)
//     defs    [{ table, column, text, pos }]   a business definition of a table or column
//               that is made in another file
//     stopped true when the file holds more than is looked at (TABLES_MAX, COLUMNS_MAX)
//   columnSig(table, column), tableSig(table)   the contract of each, in one normal form
//   foreignOf(table, name) -> { table, column } | null   the declared key of one column
//   keyNameTables(column)  -> [table names]   what a name such as customer_id may point at
//
// THE BUSINESS WORDS are comments, so that every database takes the file as it is:
//   -- @business-def What we have sold and been paid for, after refunds.
//   -- @metric net_sales = SUM(amount) - SUM(refund)
//   -- @pii
// They belong to the column on the same line, else to the next column or table below. A
// definition may name what it means: "@business-def orders.status: Where the order is now."
// COMMENT ON TABLE / COLUMN and the COMMENT '...' of MySQL count as a meaning too; a
// @business-def wins over them.
//
// WHAT IT DOES NOT DO: it runs nothing and connects to nothing; it does not play a row of
// migrations (a DROP or a RENAME changes nothing here); bodies of functions are not read.
// It never throws on a text, and it works in time that grows with the size of the text.
//
// THE RUST VERSION (crates/orchard-graph/src/schema_parse.rs) follows this file step by
// step. Both must give the same answer for the same text: change them together.

import { work } from './reader/tokens.mjs';

export const TABLES_MAX = 5000;
export const COLUMNS_MAX = 2000; // of one table
export const MEANING_MAX = 500;

const WORD_START = /[A-Za-z_\u0080-\uffff]/;
const WORD_PART = /[A-Za-z0-9_$\u0080-\uffff]/;
const DIGIT = /[0-9]/;
const SPACE = /\s/;

// ── the tokens ───────────────────────────────────────────────────────────────
// { t: 'w' word | 'q' quoted name | 's' string | 'n' number | 'p' sign, v, pos, end }

function scan(text) {
  const toks = [];
  const comments = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    work(1);
    const c = text[i];
    if (SPACE.test(c)) {
      i += 1;
    } else if (c === '-' && text[i + 1] === '-') {
      let e = text.indexOf('\n', i);
      if (e < 0) e = n;
      comments.push({ pos: i, end: e, text: text.slice(i + 2, e) });
      i = e;
    } else if (c === '/' && text[i + 1] === '*') {
      const e = text.indexOf('*/', i + 2);
      const stop = e < 0 ? n : e;
      comments.push({ pos: i, end: e < 0 ? n : e + 2, text: text.slice(i + 2, stop) });
      i = e < 0 ? n : e + 2;
    } else if (c === "'") {
      const e = stringEnd(text, i, n);
      toks.push({ t: 's', v: text.slice(i + 1, Math.max(i + 1, e - 1)).replace(/''/g, "'"), pos: i, end: e });
      i = e;
    } else if (c === '"' || c === '`') {
      let e = text.indexOf(c, i + 1);
      if (e < 0) e = n;
      toks.push({ t: 'q', v: text.slice(i + 1, e), pos: i, end: Math.min(n, e + 1) });
      i = Math.min(n, e + 1);
    } else if (c === '[' && i + 1 < n && WORD_START.test(text[i + 1])) {
      let e = text.indexOf(']', i + 1);
      if (e < 0) e = n;
      toks.push({ t: 'q', v: text.slice(i + 1, e), pos: i, end: Math.min(n, e + 1) });
      i = Math.min(n, e + 1);
    } else if (c === '$' && dollarTag(text, i, n)) {
      const tag = dollarTag(text, i, n);
      const e = text.indexOf(tag, i + tag.length);
      const end = e < 0 ? n : e + tag.length;
      toks.push({ t: 's', v: '', pos: i, end });
      i = end;
    } else if (WORD_START.test(c)) {
      let e = i + 1;
      while (e < n && WORD_PART.test(text[e])) e += 1;
      toks.push({ t: 'w', v: text.slice(i, e), pos: i, end: e });
      i = e;
    } else if (DIGIT.test(c)) {
      let e = i + 1;
      while (e < n && (DIGIT.test(text[e]) || text[e] === '.')) e += 1;
      toks.push({ t: 'n', v: text.slice(i, e), pos: i, end: e });
      i = e;
    } else {
      toks.push({ t: 'p', v: c, pos: i, end: i + 1 });
      i += 1;
    }
  }
  return { toks, comments };
}

// The end of a string that starts at i. '' is a quote inside it. MySQL also writes \': it
// counts as one only when no end of a value follows it.
function stringEnd(text, i, n) {
  let k = i + 1;
  while (k < n) {
    work(1);
    if (text[k] !== "'") {
      k += 1;
      continue;
    }
    if (text[k + 1] === "'") {
      k += 2;
      continue;
    }
    let slashes = 0;
    while (k - 1 - slashes > i && text[k - 1 - slashes] === '\\') slashes += 1;
    work(slashes);
    const after = k + 1 < n ? text[k + 1] : ';';
    if (slashes % 2 === 1 && !SPACE.test(after) && after !== ',' && after !== ')' && after !== ';') {
      k += 1;
      continue;
    }
    return k + 1;
  }
  return n;
}

// "$$" or "$body$" at i, or ''.
function dollarTag(text, i, n) {
  let e = i + 1;
  while (e < n && e - i < 64 && /[A-Za-z0-9_]/.test(text[e])) e += 1;
  if (text[e] !== '$' || DIGIT.test(text[i + 1])) return '';
  return text.slice(i, e + 1);
}

// ── small helpers on tokens ──────────────────────────────────────────────────

const low = (tok) => (tok && tok.t === 'w' ? tok.v.toLowerCase() : '');
const sign = (tok, v) => Boolean(tok) && tok.t === 'p' && tok.v === v;
const isName = (tok) => Boolean(tok) && (tok.t === 'w' || tok.t === 'q') && tok.v !== '';

// "public.users" at k: { name, next } or null.
function nameAt(toks, k, end) {
  if (k >= end || !isName(toks[k])) return null;
  let name = toks[k].v;
  let next = k + 1;
  while (next + 1 < end && sign(toks[next], '.') && isName(toks[next + 1])) {
    name += `.${toks[next + 1].v}`;
    next += 2;
  }
  return { name, next };
}

// The index of the ")" that closes the "(" at k, or `end`.
function closing(toks, k, end) {
  let depth = 0;
  for (let j = k; j < end; j++) {
    work(1);
    if (sign(toks[j], '(')) depth += 1;
    else if (sign(toks[j], ')')) {
      depth -= 1;
      if (depth === 0) return j;
    }
  }
  return end;
}

// The parts between the commas of toks[a .. b), brackets stepped over: [[from, to]].
function parts(toks, a, b) {
  const out = [];
  let from = a;
  let depth = 0;
  for (let j = a; j < b; j++) {
    work(1);
    if (sign(toks[j], '(')) depth += 1;
    else if (sign(toks[j], ')')) depth -= 1;
    else if (depth === 0 && sign(toks[j], ',')) {
      if (j > from) out.push([from, j]);
      from = j + 1;
    }
  }
  if (b > from) out.push([from, b]);
  return out;
}

// The names inside "( a, b DESC )" at k: { names, next }.
function nameList(toks, k, end) {
  if (!sign(toks[k], '(')) return { names: [], next: k };
  const close = closing(toks, k, end);
  const names = [];
  for (const [a] of parts(toks, k + 1, close)) if (isName(toks[a])) names.push(toks[a].v);
  return { names, next: Math.min(end, close + 1) };
}

// The tokens a .. b as one text: a space between two words, none around signs.
function joined(toks, a, b) {
  let out = '';
  for (let k = a; k < b; k++) {
    const wordy = toks[k].t !== 'p';
    const before = k > a ? toks[k - 1] : null;
    if (wordy && before && (before.t !== 'p' || before.v === ')')) out += ' ';
    out += toks[k].t === 's' ? `'${toks[k].v}'` : toks[k].v;
  }
  return out;
}

// ── columns ──────────────────────────────────────────────────────────────────

const AFTER_TYPE = new Set(['not', 'null', 'default', 'primary', 'unique', 'references', 'check', 'constraint', 'collate', 'generated', 'auto_increment', 'autoincrement', 'identity', 'comment', 'on', 'key', 'as', 'encode', 'storage', 'invisible', 'visible', 'options', 'masking', 'tag', 'with', 'first', 'after']);
const NOT_A_COLUMN = new Set(['constraint', 'primary', 'foreign', 'unique', 'check', 'exclude', 'index', 'key', 'fulltext', 'spatial', 'like', 'period']);

// One part of the body of a CREATE TABLE (or behind ALTER TABLE ... ADD), into the table.
function readPart(toks, a, b, table) {
  let k = a;
  if (low(toks[k]) === 'constraint') k += isName(toks[k + 1]) && !NOT_A_COLUMN.has(low(toks[k + 1])) ? 2 : 1;
  const w = low(toks[k]);
  if (w === 'primary' && low(toks[k + 1]) === 'key') {
    let j = k + 2;
    while (j < b && !sign(toks[j], '(')) j += 1;
    const { names } = nameList(toks, j, b);
    if (names.length && !table.key.length) table.key = names;
    return;
  }
  if (w === 'foreign' && low(toks[k + 1]) === 'key') {
    let j = k + 2;
    while (j < b && !sign(toks[j], '(')) j += 1;
    const { names, next } = nameList(toks, j, b);
    if (names.length && low(toks[next]) === 'references') {
      const to = nameAt(toks, next + 1, b);
      if (to) table.foreign.push({ columns: names, table: to.name, to: nameList(toks, to.next, b).names, pos: toks[k].pos });
    }
    return;
  }
  if (w === 'unique') {
    let j = k + 1;
    while (j < b && !sign(toks[j], '(')) j += 1;
    const { names } = nameList(toks, j, b);
    if (names.length === 1) table.alone.push(names[0]);
    return;
  }
  // "key" and "index" are also good names of a column: they start a constraint only when a
  // "(" comes before any type.
  if (NOT_A_COLUMN.has(w)) {
    const plain = (w === 'key' || w === 'index' || w === 'period' || w === 'like') && toks[k + 1] && toks[k + 1].t === 'w' && !sign(toks[k + 2], '(') && k === a && w !== 'like';
    if (!plain) return;
  }
  if (!isName(toks[k]) || table.columns.length >= COLUMNS_MAX) return;
  const column = { name: toks[k].v, type: '', pos: toks[k].pos, end: toks[b - 1].end, required: false, unique: false, meaning: null, personal: false };
  let j = k + 1;
  while (j < b && !(toks[j].t === 'w' && AFTER_TYPE.has(low(toks[j])))) {
    if (sign(toks[j], '(')) j = closing(toks, j, b);
    j += 1;
  }
  column.type = joined(toks, k + 1, Math.min(j, b)).toUpperCase();
  j = Math.min(j, b);
  while (j < b) {
    work(1);
    const word = low(toks[j]);
    if (sign(toks[j], '(')) {
      j = closing(toks, j, b) + 1;
      continue;
    }
    if (word === 'not' && low(toks[j + 1]) === 'null') {
      column.required = true;
      j += 1;
    } else if (word === 'primary' && low(toks[j + 1]) === 'key') {
      if (!table.key.length) table.key = [column.name];
      j += 1;
    } else if (word === 'unique') column.unique = true;
    else if (word === 'comment' && toks[j + 1] && toks[j + 1].t === 's') {
      column.meaning = meaningOf(toks[j + 1].v);
      j += 1;
    } else if (word === 'references') {
      const to = nameAt(toks, j + 1, b);
      if (to) {
        const list = nameList(toks, to.next, b);
        table.foreign.push({ columns: [column.name], table: to.name, to: list.names, pos: toks[j].pos });
        j = list.next - 1;
      }
    }
    j += 1;
  }
  if (!table.columns.some((c) => same(c.name, column.name))) table.columns.push(column);
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

function meaningOf(text) {
  const s = text.replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const all = [...s];
  return all.length > MEANING_MAX ? all.slice(0, MEANING_MAX).join('') : s;
}

// ── the statements ───────────────────────────────────────────────────────────

const newTable = (name, kind, pos, end, here) => ({ name, kind, pos, end, columns: [], key: [], foreign: [], sources: [], query: '', meaning: null, metrics: [], here, alone: [] });
const BEFORE_TABLE = new Set(['or', 'replace', 'global', 'local', 'temp', 'temporary', 'unlogged', 'external', 'transient', 'foreign', 'virtual', 'materialized', 'recursive', 'secure', 'force', 'algorithm', 'definer', 'sql', 'security', 'invoker', 'undefined', 'merge', 'temptable', 'hybrid', 'dynamic', 'iceberg']);
const DATA_WORDS = new Set(['select', 'insert', 'replace', 'update', 'delete', 'with', 'truncate', 'merge']);

export function parseSchema(value) {
  const text = typeof value === 'string' ? value : '';
  const { toks, comments } = scan(text);
  const out = { tables: [], others: [], defs: [], stopped: false };
  const byName = new Map();
  const find = (name) => byName.get(name.toLowerCase()) || null;
  const add = (table) => {
    const key = table.name.toLowerCase();
    if (byName.has(key)) return byName.get(key);
    if (out.tables.length >= TABLES_MAX) {
      out.stopped = true;
      return null;
    }
    byName.set(key, table);
    out.tables.push(table);
    return table;
  };
  const said = []; // COMMENT ON ...: [name parts, text]
  let a = 0;
  while (a < toks.length) {
    let b = a;
    while (b < toks.length && !sign(toks[b], ';')) {
      work(1);
      b += 1;
    }
    if (b > a) statement(text, toks, a, b, { out, find, add, said });
    a = b + 1;
  }
  for (const [what, name, meaning] of said) {
    if (what === 'table') {
      const t = find(name);
      if (t && !t.meaning) t.meaning = meaning;
      continue;
    }
    const cut = name.lastIndexOf('.');
    const t = cut > 0 ? find(name.slice(0, cut)) : null;
    const c = t ? t.columns.find((x) => same(x.name, name.slice(cut + 1))) : null;
    if (c && !c.meaning) c.meaning = meaning;
  }
  readWords(text, toks, comments, out, find);
  for (const t of out.tables) {
    for (const c of t.columns) {
      if (t.key.some((k) => same(k, c.name))) c.required = true;
      if ((t.key.length === 1 && same(t.key[0], c.name)) || t.alone.some((x) => same(x, c.name))) c.unique = true;
    }
    delete t.alone;
  }
  return out;
}

function statement(text, toks, a, b, s) {
  const first = low(toks[a]);
  const pos = toks[a].pos;
  const end = toks[b - 1].end;
  if (DATA_WORDS.has(first) || sign(toks[a], '(')) {
    s.out.others.push({ pos, end });
    return;
  }
  if (first === 'comment' && low(toks[a + 1]) === 'on') {
    const what = low(toks[a + 2]);
    const name = nameAt(toks, a + 3, b);
    if (!name || low(toks[name.next]) !== 'is' || !toks[name.next + 1] || toks[name.next + 1].t !== 's') return;
    const meaning = meaningOf(toks[name.next + 1].v);
    if (meaning && (what === 'table' || what === 'view' || what === 'column')) s.said.push([what === 'column' ? 'column' : 'table', name.name, meaning]);
    return;
  }
  if (first === 'alter' && low(toks[a + 1]) === 'table') {
    alterTable(toks, a, b, s);
    return;
  }
  if (first !== 'create') return;
  let k = a + 1;
  while (k < b && ((toks[k].t === 'w' && BEFORE_TABLE.has(low(toks[k]))) || sign(toks[k], '=') || sign(toks[k], '@') || (toks[k].t !== 'w' && k > a + 1 && toks[k].t !== 'p') || (sign(toks[k - 1], '@') && isName(toks[k])))) k += 1;
  const what = low(toks[k]);
  if (what !== 'table' && what !== 'view') return;
  k += 1;
  while (k < b && (low(toks[k]) === 'if' || low(toks[k]) === 'not' || low(toks[k]) === 'exists')) k += 1;
  const name = nameAt(toks, k, b);
  if (!name) return;
  const table = s.add(newTable(name.name, what, pos, end, true));
  if (!table) return;
  if (!table.here) {
    // An ALTER of this file stood before the CREATE.
    table.here = true;
    table.pos = pos;
    table.end = end;
    table.kind = what;
  } else if (table.pos !== pos) return; // the same table made a second time in one file
  k = name.next;
  if (what === 'table' && sign(toks[k], '(')) {
    const close = closing(toks, k, b);
    for (const [x, y] of parts(toks, k + 1, close)) readPart(toks, x, y, table);
    k = close + 1;
  }
  for (; k < b; k++) {
    const w = low(toks[k]);
    if (w === 'as') {
      if (k + 1 < b) {
        table.sources.push(...namesRead(toks, k + 1, b));
        table.query = joined(toks, k + 1, b);
      }
      break;
    }
    if (w === 'comment') {
      const at = sign(toks[k + 1], '=') ? k + 2 : k + 1;
      if (at < b && toks[at].t === 's') table.meaning = meaningOf(toks[at].v);
    }
  }
}

// ALTER TABLE [IF EXISTS] [ONLY] name ADD ..., ADD ...
function alterTable(toks, a, b, s) {
  let k = a + 2;
  while (k < b && (low(toks[k]) === 'if' || low(toks[k]) === 'exists' || low(toks[k]) === 'only')) k += 1;
  const name = nameAt(toks, k, b);
  if (!name) return;
  let table = s.find(name.name);
  for (const [x, y] of parts(toks, name.next, b)) {
    if (low(toks[x]) !== 'add') continue;
    let j = x + 1;
    if (low(toks[j]) === 'column') j += 1;
    while (j < y && (low(toks[j]) === 'if' || low(toks[j]) === 'not' || low(toks[j]) === 'exists')) j += 1;
    if (j >= y) continue;
    if (!table) table = s.add(newTable(name.name, 'table', toks[a].pos, toks[b - 1].end, false));
    if (!table) return;
    if (sign(toks[j], '(')) {
      const close = closing(toks, j, y);
      for (const [p, q] of parts(toks, j + 1, close)) readPart(toks, p, q, table);
    } else readPart(toks, j, y, table);
  }
}

// The tables that toks[a .. b) reads: the names after FROM and JOIN, without the names a
// WITH gives to its own parts and without function calls.
function namesRead(toks, a, b) {
  const own = new Set();
  for (let k = a; k + 2 < b; k++) if (isName(toks[k]) && low(toks[k + 1]) === 'as' && sign(toks[k + 2], '(')) own.add(toks[k].v.toLowerCase());
  const out = [];
  const seen = new Set();
  const take = (k) => {
    const name = nameAt(toks, k, b);
    if (!name || sign(toks[name.next], '(')) return name ? name.next : k;
    const key = name.name.toLowerCase();
    if (!own.has(key) && !seen.has(key) && low(toks[k]) !== 'lateral' && low(toks[k]) !== 'select') {
      seen.add(key);
      out.push({ name: name.name, pos: toks[k].pos });
    }
    return name.next;
  };
  for (let k = a; k < b; k++) {
    work(1);
    const w = low(toks[k]);
    if (w === 'join') take(k + 1);
    if (w !== 'from' || (k > a && low(toks[k - 1]) === 'distinct')) continue;
    let j = low(toks[k + 1]) === 'only' ? k + 2 : k + 1;
    while (j < b && isName(toks[j])) {
      j = take(j);
      if (low(toks[j]) === 'as') j += 2;
      else if (isName(toks[j]) && sign(toks[j + 1], ',')) j += 1;
      if (!sign(toks[j], ',')) break;
      j += 1;
    }
  }
  return out;
}

// ── the business words in the comments ───────────────────────────────────────

const MARK = /@(business-def|metric|pii)(?![A-Za-z0-9_-])[ \t]*:?[ \t]*(.*)$/;
const NAMED = /^([A-Za-z_][A-Za-z0-9_$]*(?:\.[A-Za-z_][A-Za-z0-9_$]*)*)[ \t]*:[ \t]+(.+)$/;
const METRIC = /^([A-Za-z_][A-Za-z0-9_]*)[ \t]*[:=][ \t]*(.+)$/;

// One line of a text that may hold a mark: { mark, rest } or null.
export function markIn(line) {
  const m = MARK.exec(line.replace(/[\r\n]+$/, ''));
  return m ? { mark: m[1], rest: m[2].trim() } : null;
}

// "orders.status: Where it is now" -> { name, text } or null.
export function namedDef(rest) {
  const m = NAMED.exec(rest);
  return m ? { name: m[1], text: m[2].trim() } : null;
}

function readWords(text, toks, comments, out, find) {
  // Every column in the order of the file, with its table; every table by its start.
  const columns = [];
  const starts = new Map();
  for (const t of out.tables) {
    starts.set(t.pos, t);
    for (const c of t.columns) columns.push({ t, c });
  }
  columns.sort((x, y) => x.c.pos - y.c.pos);
  let at = 0; // the first column behind the comment
  let tk = 0; // the first token behind the comment
  for (const note of comments) {
    while (at < columns.length && columns[at].c.pos < note.pos) at += 1;
    while (tk < toks.length && toks[tk].pos < note.pos) tk += 1;
    if (!note.text.includes('@')) continue;
    work(note.text.length);
    for (const line of note.text.split('\n')) {
      const got = markIn(line);
      if (!got) continue;
      const spot = spotOf(text, toks, note, tk, at, columns, starts);
      if (got.mark === 'pii') {
        const named = got.rest ? columnNamed(got.rest, find) : null;
        const c = named || (spot ? spot.c : null);
        if (c) c.personal = true;
      } else if (got.mark === 'metric') {
        const m = METRIC.exec(got.rest);
        const t = spot ? spot.t : null;
        if (m && t && !t.metrics.some((x) => same(x.name, m[1]))) t.metrics.push({ name: m[1], formula: meaningOf(m[2]), pos: note.pos });
      } else if (got.rest) {
        const named = namedDef(got.rest);
        const to = named ? find(named.name) || columnNamed(named.name, find) : null;
        if (to) to.meaning = meaningOf(named.text);
        else if (named && named.name.includes('.')) {
          const cut = named.name.lastIndexOf('.');
          out.defs.push({ table: named.name.slice(0, cut), column: named.name.slice(cut + 1), text: meaningOf(named.text), pos: note.pos });
        } else if (spot) (spot.c || spot.t).meaning = meaningOf(got.rest);
      }
    }
  }
}

function columnNamed(name, find) {
  const cut = name.lastIndexOf('.');
  const t = cut > 0 ? find(name.slice(0, cut)) : null;
  return t ? t.columns.find((c) => same(c.name, name.slice(cut + 1))) || null : null;
}

// What a comment stands beside: { t, c } (c null: the table itself), or null.
function spotOf(text, toks, note, tk, at, columns, starts) {
  const before = at > 0 ? columns[at - 1] : null;
  if (before && !text.slice(before.c.pos, note.pos).includes('\n')) return before;
  const next = at < columns.length ? columns[at] : null;
  if (next && next.t.pos < note.pos && note.pos < next.t.end) return next;
  if (before && before.t.pos < note.pos && note.pos < before.t.end) return { t: before.t, c: null };
  const t = tk < toks.length ? starts.get(toks[tk].pos) : null;
  return t ? { t, c: null } : null;
}

// ── what the readers and the commands ask of a table ─────────────────────────

export function foreignOf(table, name) {
  for (const f of table.foreign) {
    const k = f.columns.findIndex((c) => same(c, name));
    if (k >= 0) return { table: f.table, column: f.to[k] || null };
  }
  return null;
}

export function columnSig(table, column) {
  const key = table.key.some((k) => same(k, column.name));
  const to = foreignOf(table, column.name);
  return [`${column.name} ${column.type}`.trim(), key ? 'PRIMARY KEY' : column.required ? 'NOT NULL' : '', !key && column.unique ? 'UNIQUE' : '', to ? `REFERENCES ${to.table}${to.column ? `(${to.column})` : ''}` : ''].filter(Boolean).join(' ');
}

export const tableSig = (table) => `${table.kind} ${table.name}${table.columns.length ? ` (${table.columns.map((c) => c.name).join(', ')})` : ''}`;

// customer_id, customerId, CUSTOMER_ID -> customer, customers. [] for a name that says nothing.
export function keyNameTables(name) {
  const m = /^(.*[A-Za-z0-9])(?:_id|_ID|_Id|Id|ID)$/.exec(name);
  if (!m) return [];
  const base = m[1].replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  if (base.length < 2) return [];
  const out = [base, `${base}s`, `${base}es`];
  if (/[^aeiou]y$/.test(base)) out.push(`${base.slice(0, -1)}ies`);
  return out;
}
