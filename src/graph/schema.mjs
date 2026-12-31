// The database as the company knows it: the tables of the store, what they mean, how they
// hang together, which code uses them, and who vouches for it.
//
//   schema.list { line?, all?, limit? }   every table the asker may read
//   schema.show { line?, table }          one table: its meaning, columns, relations, code
//   meaningsOfChange(store, view, gate, change)   what a change did to the meanings: which
//                                         checks it made out of date, and who uses the tables
//
// It also puts the meanings into the context of a piece (the hook of graph/context.mjs), and
// tells the person who checked a table that a change made the check out of date (a notice).
//
// It reads the text of the database files again at each question (graph/schema-parse.mjs),
// so nothing is stored that could be out of date. A CREATE TABLE inside a program counts as
// well. Tables of one name in several files (a row of migrations) are shown as one: the
// first CREATE by the order of the paths, with the columns the others add.
//
// THE RELATIONS. A declared key (REFERENCES) is sure: "declared", 95. A column with no key
// whose name says one (customer_id) is a guess: "by its name", 60, and is shown as one.
//
// Every file goes through the one read check before it is read here; what the asker may not
// read is not there for them: no table, no relation, no count.

import crypto from 'node:crypto';
import { fail } from '../base/errors.mjs';
import { defineAsk } from '../door/asks.mjs';
import { couldRead } from '../door/reading.mjs';
import { grayOf } from '../truth/gray.mjs';
import { DAY_MS } from '../truth/ledger.mjs';
import { TO_KNOW_DAYS, registerNoticeSource } from '../truth/notices.mjs';
import { showPerson } from '../truth/persons.mjs';
import { checkRefName, readRef } from '../truth/refs.mjs';
import { registerOf } from '../truth/registry.mjs';
import { certifiedTable, certifiedTables } from '../truth/schema.mjs';
import { ENTRIES_MAX, NOTICE_CHANGES, NOTICE_LINE, affectedBy, openGate, readingOfContent, walkReadable } from './alerts.mjs';
import { placeOf } from './ask.mjs';
import { CHANNEL_SCORES } from './channels.mjs';
import { graphFor, graphOf } from './build.mjs';
import { setContextMeanings } from './context.mjs';
import { GraphRows, lineKey, pointOf } from './graph.mjs';
import { languageOf } from './reader/index.mjs';
import { columnSig, foreignOf, keyNameTables, markIn, namedDef, parseSchema } from './schema-parse.mjs';
import { maskedText } from './words.mjs';

const FILES_MAX = 2000;
const LIST_DEFAULT = 200;
const LIST_MAX = 2000;
const USED_MAX = 100;

const low = (s) => s.toLowerCase();
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function gateOf(ctx) {
  const paths = new Map();
  return Object.freeze({
    nodes: (list) => {
      const ok = new Set(ctx.filter(list.map(pointOf)).map((p) => p.id));
      return list.filter((n) => ok.has(n.id));
    },
    path(path) {
      if (!paths.has(path)) paths.set(path, ctx.filter([{ kind: 'file', id: path, pathOnly: true }]).length > 0);
      return paths.get(path);
    },
  });
}

// The SQL inside a string of a program: from its CREATE to the quote that ends the string.
function sqlInside(slice) {
  const from = slice.search(/\bcreate\s/i);
  return from < 0 ? null : slice.slice(from).replace(/["'`]+[#\s]*$/, '');
}

const TABLE_REFS = ['table', 'key-to', 'key-name', 'defines'];

// The files that may say something about a table, as far as the gate lets them through.
function tableFiles(view, gate) {
  const all = [...new Set(TABLE_REFS.flatMap((k) => view.refPaths(`#${k}`)))].sort(byText);
  return walkReadable(view, gate, all, FILES_MAX);
}

// { tables: Map lower name -> table, stopped }, as the files are at the head of the view.
function readTables(view, gate) {
  const walk = tableFiles(view, gate);
  const files = [];
  for (const path of walk.paths) {
    const reading = view.reading(path);
    if (reading && reading.state === 'read') files.push([path, fileSays(path, reading, () => view.textFull(path))]);
  }
  return { tables: merged(files), stopped: walk.stopped };
}

// All that one file says about tables: { tables: [{ t, line, columns: [line] }], defs }. It is
// only read afterwards, never changed: what one content says is kept for a walk over changes.
function fileSays(path, reading, textOf) {
  const out = { tables: [], defs: [] };
  if (reading.language === 'sql') {
    const text = textOf();
    if (text === null) return out;
    const lineAt = linesOf(text);
    const got = parseSchema(text);
    for (const t of got.tables) out.tables.push({ t, line: lineAt(t.pos), columns: t.columns.map((c) => lineAt(c.pos)) });
    for (const d of got.defs) out.defs.push({ table: d.table, column: d.column, text: d.text, path, line: lineAt(d.pos) });
    return out;
  }
  for (const r of reading.refs) {
    if (r.kind !== 'defines') continue;
    const mark = markIn(r.text);
    const named = mark ? namedDef(mark.rest) : null;
    if (named) out.defs.push({ table: r.name, column: r.as || null, text: named.text, path, line: r.line });
  }
  const pieces = reading.pieces.filter((p) => p.kind === 'table');
  const text = pieces.length ? textOf() : null;
  const bytes = text === null ? null : Buffer.from(text, 'utf8');
  for (const p of pieces) {
    const sql = bytes ? sqlInside(bytes.subarray(p.start, p.end).toString('utf8')) : null;
    const t = (sql ? parseSchema(sql).tables.find((x) => low(x.name) === low(p.name)) : null) || { name: p.name, kind: 'table', pos: 0, end: 0, columns: [], key: [], foreign: [], sources: [], query: '', meaning: null, metrics: [], here: true };
    out.tables.push({ t, line: p.line, columns: t.columns.map(() => p.line) });
  }
  return out;
}

// files: [[path, what fileSays gave]] -> Map lower name -> table. table: what schema-parse
// gives, with files: [{ path, line }], and pos and lines gone. A table may be made in one
// file and changed in another.
function merged(files) {
  const tables = new Map();
  const defs = files.flatMap(([, says]) => says.defs);
  const take = (path, one) => {
    const t = one.t;
    const at = { path, line: one.line };
    const columns = t.columns.map((c, i) => ({ ...c, path, line: one.columns[i] }));
    const have = tables.get(low(t.name));
    if (!have) {
      tables.set(low(t.name), { ...t, columns, foreign: [...t.foreign], sources: [...t.sources], metrics: [...t.metrics], files: [at] });
      return;
    }
    have.files.push(at);
    if (t.here && !have.here) Object.assign(have, { here: true, name: t.name, kind: t.kind, files: [at, ...have.files.slice(0, -1)] });
    for (const c of columns) if (!have.columns.some((x) => low(x.name) === low(c.name))) have.columns.push(c);
    for (const f of t.foreign) if (!f.columns.every((c) => foreignOf(have, c))) have.foreign.push(f);
    if (t.query) have.query = have.query ? `${have.query}\n${t.query}` : t.query;
    for (const s of t.sources) if (!have.sources.some((x) => low(x.name) === low(s.name))) have.sources.push(s);
    for (const m of t.metrics) if (!have.metrics.some((x) => low(x.name) === low(m.name))) have.metrics.push(m);
    if (!have.key.length) have.key = t.key;
    if (!have.meaning) have.meaning = t.meaning;
  };
  for (const [path, says] of files) for (const one of says.tables) take(path, one);
  for (const t of tables.values()) {
    t.defs = [];
    for (const c of t.columns) c.defs = [];
  }
  for (const d of defs) {
    // "orders.status" is a column of orders; "shop.orders" may be a table with its schema.
    const whole = d.column ? tables.get(low(`${d.table}.${d.column}`)) : null;
    const t = whole || tables.get(low(d.table));
    if (!t) continue;
    const c = !whole && d.column ? t.columns.find((x) => low(x.name) === low(d.column)) : null;
    if (d.column && !whole && !c) continue;
    (c || t).defs.push({ text: d.text, path: d.path, line: d.line });
  }
  return tables;
}

function linesOf(text) {
  const starts = [0];
  for (let k = text.indexOf('\n'); k >= 0; k = text.indexOf('\n', k + 1)) starts.push(k + 1);
  return (pos) => {
    let a = 0;
    let b = starts.length;
    while (b - a > 1) {
      const mid = (a + b) >> 1;
      if (starts[mid] <= pos) a = mid;
      else b = mid;
    }
    return a + 1;
  };
}

// Where a column points: { table, column, how, score } or null.
function pointsTo(tables, t, c) {
  const to = foreignOf(t, c.name);
  if (to) {
    const other = tables.get(low(to.table));
    return { table: other ? other.name : to.table, column: to.column || (other && other.key.length === 1 ? other.key[0] : null), how: 'declared', score: CHANNEL_SCORES['sql-foreign-key'] };
  }
  for (const name of keyNameTables(c.name)) {
    const other = name === low(t.name) ? null : tables.get(name);
    if (!other) continue;
    const col = other.columns.find((x) => low(x.name) === 'id') || other.columns.find((x) => low(x.name) === low(c.name));
    return { table: other.name, column: col ? col.name : null, how: 'by its name', score: CHANNEL_SCORES['sql-key-name'] };
  }
  return null;
}

const meaningOf = (x) => x.meaning || (x.defs.length ? x.defs[0].text : null);

// What a person vouches for, as one text, and its hash. The query of a view is part of it: a
// view that says "the last 90 days" in words and counts 60 is not what was checked.
export function markOf(t) {
  const lines = [`${t.kind} ${t.name}`, `= ${meaningOf(t) || ''}`];
  for (const c of [...t.columns].sort((a, b) => byText(a.name, b.name))) lines.push(`${columnSig(t, c)}${c.personal ? ' PERSONAL' : ''} = ${meaningOf(c) || ''}`);
  for (const m of [...t.metrics].sort((a, b) => byText(a.name, b.name))) lines.push(`metric ${m.name} = ${m.formula}`);
  for (const s of t.sources.map((x) => x.name).sort(byText)) lines.push(`reads ${s}`);
  if (t.query) lines.push(`made by ${t.query}`);
  return crypto.createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
}

function vouched(store, t) {
  const row = certifiedTable(store, t.name);
  if (!row) return { state: 'no', by: null, at: null };
  return { state: row.mark === markOf(t) ? 'yes' : 'out of date', by: showPerson(store, registerOf(store).personOf(row.who)), at: row.at };
}

const lineOf = (args) => checkRefName(args.line === undefined || args.line === null ? 'main' : args.line);

defineAsk('schema.list', {
  run(ctx, args) {
    const view = graphFor(ctx, lineOf(args));
    const { tables, stopped } = readTables(view, gateOf(ctx));
    const limit = Number.isSafeInteger(args.limit) && args.limit >= 1 ? Math.min(args.limit, LIST_MAX) : LIST_DEFAULT;
    const all = [...tables.values()].sort((a, b) => byText(low(a.name), low(b.name)));
    const rows = all.slice(0, limit).map((t) => ({ name: t.name, kind: t.kind, path: t.files[0].path, line: t.files[0].line, columns: t.columns.length, meaning: meaningOf(t), personal: t.columns.some((c) => c.personal), certified: vouched(ctx.store, t).state }));
    return { line: view.line, tables: rows, leftOut: all.length - rows.length, stopped };
  },
});

defineAsk('schema.show', {
  run(ctx, args) {
    if (typeof args.table !== 'string' || !args.table || args.table.length > 400) fail('USAGE', 'name the table, such as orders');
    const view = graphFor(ctx, lineOf(args));
    const gate = gateOf(ctx);
    const { tables, stopped } = readTables(view, gate);
    const t = tables.get(low(args.table));
    if (!t) fail('UNKNOWN', `there is no table "${args.table.slice(0, 120)}" on the line "${view.line}" that you may read`);
    const columns = t.columns.map((c) => ({
      name: c.name,
      type: c.type,
      key: t.key.some((k) => low(k) === low(c.name)),
      required: c.required,
      unique: c.unique,
      personal: c.personal,
      meaning: meaningOf(c),
      definitions: c.defs,
      to: pointsTo(tables, t, c),
      path: c.path,
      line: c.line,
    }));
    const from = [];
    for (const other of tables.values()) {
      for (const c of other.columns) {
        const to = pointsTo(tables, other, c);
        if (to && low(to.table) === low(t.name)) from.push({ table: other.name, column: c.name, to: to.column, how: to.how, score: to.score });
      }
    }
    from.sort((a, b) => byText(`${low(a.table)}.${low(a.column)}`, `${low(b.table)}.${low(b.column)}`));
    // The code that reads or writes it, and the views made from it.
    const users = new Map();
    for (const node of view.byName(t.name)) {
      if (node.kind !== 'table') continue;
      for (const l of view.in(node.id)) if (l.kind === 'queries' && !users.has(l.from)) users.set(l.from, view.node(l.from));
    }
    const mine = gate.nodes([...users.values()].filter(Boolean)).sort((a, b) => byText(placeOf(a), placeOf(b)));
    // A bridge joins two tables: it points at two or more, and holds little else.
    const targets = new Set(columns.filter((c) => c.to && low(c.to.table) !== low(t.name)).map((c) => low(c.to.table)));
    const plain = columns.filter((c) => !c.to && !c.key).length;
    return {
      line: view.line,
      name: t.name,
      kind: t.kind,
      files: t.files,
      meaning: meaningOf(t),
      definitions: t.defs,
      columns,
      metrics: t.metrics.map((m) => ({ name: m.name, formula: m.formula })),
      reads: t.sources.map((s) => s.name),
      from,
      bridge: targets.size >= 2 && plain <= 2,
      usedBy: mine.slice(0, USED_MAX).map((n) => ({ place: placeOf(n), kind: n.kind, line: n.line })),
      leftOut: Math.max(0, mine.length - USED_MAX),
      certified: vouched(ctx.store, t),
      mark: markOf(t),
      stopped,
    };
  },
});

// ── the meanings in the context of a piece (the hook of graph/context.mjs) ───

const HEAD = '== what the data means ==\n';
const SILENT_MAX = 8; // names of tables without a meaning in one context
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

// Who checked it, by the person word: a real name stays in the person card.
export function checkOf(store, t) {
  const row = certifiedTable(store, t.name);
  if (!row) return { checked: 'no', by: null, at: null };
  return { checked: row.mark === markOf(t) ? 'yes' : 'out of date', by: registerOf(store).personOf(row.who), at: row.at };
}

export function checkText(c) {
  if (c.checked === 'no') return 'NOT CHECKED: no person has checked it yet.';
  const who = `${c.by || 'a person'} on ${dayOf(c.at)}`;
  return c.checked === 'yes' ? `CHECKED by ${who}.` : `OUT OF DATE: checked by ${who}, and changed since. Ask a person before you rely on it.`;
}

setContextMeanings(({ store, view, gate, tables: asked, room }) => {
  const { tables } = readTables(view, gate);
  const near = asked.map((name) => tables.get(low(name))).filter(Boolean);
  if (!near.length) return null;
  const parts = [];
  const meanings = [];
  const silent = [];
  let used = Buffer.byteLength(HEAD, 'utf8');
  let leftOut = 0;
  const fits = (text) => {
    const cost = Buffer.byteLength(text, 'utf8');
    if (used + cost > room) return false;
    parts.push(text);
    used += cost;
    return true;
  };
  for (const t of near) {
    const check = checkOf(store, t);
    const columns = t.columns.filter((c) => meaningOf(c) || c.personal);
    if (!meaningOf(t) && !t.metrics.length && !columns.length && check.checked === 'no') {
      silent.push(t.name);
      continue;
    }
    const at = t.files[0];
    // The meaning and its check are one block: no meaning is shown without its check.
    if (!fits(`${t.name} (${t.kind}, ${at.path}:${at.line}): ${meaningOf(t) || 'no meaning is written for it'}\n    ${checkText(check)}\n`)) {
      leftOut += 1;
      continue;
    }
    meanings.push({ table: t.name, kind: t.kind, path: at.path, line: at.line, meaning: meaningOf(t), ...check });
    for (const m of t.metrics) fits(`    metric ${m.name} = ${m.formula}\n`);
    for (const c of columns) fits(`    column ${c.name}: ${[meaningOf(c), c.personal ? 'personal data' : null].filter(Boolean).join('; ')}\n`);
  }
  const rest = silent.length > SILENT_MAX ? ` and ${silent.length - SILENT_MAX} more` : '';
  if (silent.length) fits(`No meaning is written for: ${silent.slice(0, SILENT_MAX).join(', ')}${rest}. Do not guess it: ask a person.\n`);
  return { text: parts.length ? `${HEAD}${parts.join('')}` : '', meanings, leftOut };
});

// ── what a change did to the meanings ────────────────────────────────────────

const USERS_MAX = 20;

// The files as they were at some change. What a file says is worked out once for each
// content, so that a walk over many changes costs little more than a look at the head.
//   past.tables(root, paths) -> the tables of these files at that root
//   past.around(change)      -> { before, after }, or null when the change touched no file that
//                               says anything about a table. The files the change did not touch
//                               are the ones the line names now, each as it was at that change.
//   past.tablesAt(root, extra)  -> the tables of the files the line names now, and of the paths
//                               in `extra`, as they were at that root
//   past.reading(root, path) -> what the reader found in the file at that root, or null
//   past.says(root, path)    -> what the file says about tables, or null: nothing
export function pastOf(store, view, gate) {
  const rows = new GraphRows(store.derived, lineKey(view.line));
  const seen = new Map(); // "path\nhash" -> what fileSays gave, or null: it says nothing
  let named = null;
  const namedNow = () => {
    named = named || tableFiles(view, gate).paths;
    return named;
  };
  const says = (root, path) => {
    const e = root ? store.trees.get(root, path) : null;
    if (!e || !e.hash) return null;
    const key = `${path}\n${e.hash}`;
    if (!seen.has(key)) {
      const reading = readingOfContent(store, rows, path, e.hash, e.mode);
      const about = reading && reading.refs.some((r) => TABLE_REFS.includes(r.kind));
      seen.set(key, about ? fileSays(path, { ...reading, language: languageOf(path) }, () => textOfContent(store, e.hash)) : null);
    }
    return seen.get(key);
  };
  const tables = (root, paths) => merged(paths.map((path) => [path, says(root, path)]).filter(([, s]) => s));
  return {
    says,
    tables,
    tablesAt: (root, extra = []) => tables(root, [...new Set([...namedNow(), ...extra])].sort(byText)),
    reading(root, path) {
      const e = root ? store.trees.get(root, path) : null;
      return e && e.hash ? readingOfContent(store, rows, path, e.hash, e.mode) : null;
    },
    around(c) {
      const roots = [c.parents[0] ? store.rootOf(c.parents[0]) : null, store.rootOf(c.id)];
      const touched = c.entries.slice(0, ENTRIES_MAX).map((e) => e.path).filter((path) => gate.path(path) && roots.some((root) => says(root, path)));
      if (!touched.length) return null;
      const paths = [...new Set([...namedNow(), ...touched])].sort(byText);
      return { before: tables(roots[0], paths), after: tables(roots[1], paths) };
    },
  };
}

function textOfContent(store, hash) {
  if (grayOf(store, hash)) return null;
  try {
    const bytes = store.content.get(hash);
    return bytes ? maskedText(bytes) : null;
  } catch {
    return null;
  }
}

// The words written beside a table, as one text. The same for no table and for no words.
const wordsOf = (t) => JSON.stringify(!t ? [null, [], []] : [meaningOf(t), t.columns.filter((c) => meaningOf(c)).map((c) => [low(c.name), meaningOf(c)]), t.metrics.map((m) => [low(m.name), m.formula])]);

// [{ table, kind, path, line, before, after, reworded, made, checked, by, at, usedBy, leftOut }]
//   before, after   what the table meant before the change and after it (null: no words, or
//                   the table is gone)
//   reworded        false: the words stayed, and what the table holds or counts changed
//   made            true: a person had checked it as it was, and this change ended that
//   checked, by, at the check as it stands now ('yes': somebody checked it again since)
//   usedBy          the places that use the table, as the graph knows them
// A table that nobody checked is told only when its words changed. The checked ones first.
export function meaningsOfChange(store, view, gate, changeId) {
  const c = store.change(changeId);
  const around = c ? pastOf(store, view, gate).around(c) : null;
  if (!around) return [];
  let head = null;
  const out = [];
  for (const [key, b] of around.before) {
    const a = around.after.get(key) || null;
    const mark = markOf(b);
    if (a && markOf(a) === mark) continue;
    const row = certifiedTable(store, b.name);
    const reworded = wordsOf(a) !== wordsOf(b);
    if (!row && !reworded) continue;
    head = head || readTables(view, gate).tables;
    const now = head.get(key) || null;
    const users = new Map();
    let leftOut = 0;
    for (const node of gate.nodes(view.byName(b.name).filter((n) => n.kind === 'table' && low(n.name) === key))) {
      const got = affectedBy(view, gate, node.id, { limit: USERS_MAX });
      leftOut += got.leftOut;
      for (const r of got.rows) users.set(r.node.id, placeOf(r.node));
    }
    const check = now ? checkOf(store, now) : { ...checkOf(store, b), ...(row ? { checked: 'out of date' } : {}) };
    out.push({ table: (a || b).name, kind: (a || b).kind, path: (a || b).files[0].path, line: (a || b).files[0].line, before: meaningOf(b), after: a ? meaningOf(a) : null, gone: !a, reworded, made: Boolean(row) && row.mark === mark, ...check, usedBy: [...users.values()], leftOut });
  }
  return out.sort((x, y) => Number(y.made) - Number(x.made) || byText(low(x.table), low(y.table)));
}

// ── the notice for the person who checked a table ────────────────────────────
//
//   what  'checked-meaning-changed'
//   name  "<node id>@<change id>": the table and the change that made the check out of date
//         (the id of the check itself, r_…, when the table is gone)
//   ask   the person who made the change
// It goes by itself when somebody checks the table again. As with every notice: no name of a
// table, no path, no content; nothing for a person who may not read the table; nothing for
// the maker of the change.

const remembered = new WeakMap(); // store -> { key, rows }

function endedChecks(store, now) {
  const rows = certifiedTables(store);
  const ref = rows.length ? readRef(store, NOTICE_LINE) : null;
  if (!ref || !ref.target) return [];
  const key = `${ref.target}\n${rows.map((r) => r.id).join('\n')}`;
  const memo = remembered.get(store);
  if (memo && memo.key === key) return memo.rows;
  const view = graphOf(store, NOTICE_LINE);
  const past = pastOf(store, view, openGate);
  const tables = past.tables(store.rootOf(view.head), tableFiles(view, openGate).paths);
  const register = registerOf(store);
  const open = new Map();
  for (const r of rows) {
    const t = tables.get(low(r.table));
    if (!t || markOf(t) !== r.mark) open.set(low(r.table), r);
  }
  const out = [];
  let cur = view.head;
  for (let n = 0; open.size && cur && n < NOTICE_CHANGES; n += 1) {
    const c = store.change(cur);
    if (!c || now >= c.time + TO_KNOW_DAYS * DAY_MS) break;
    const around = past.around(c);
    for (const [name, r] of around ? open : []) {
      const b = around.before.get(name);
      const a = around.after.get(name);
      if (!b || markOf(b) !== r.mark || (a && markOf(a) === r.mark)) continue;
      open.delete(name);
      const node = view.byName(r.table).find((x) => x.kind === 'table' && low(x.name) === name) || null;
      out.push({ person: register.personOf(r.who), author: register.personOf(c.author), name: `${node ? node.id : r.id}@${c.id}`, date: c.time, point: node ? pointOf(node) : { kind: 'file', id: r.path, pathOnly: true } });
    }
    cur = c.parents[0] || null;
  }
  remembered.set(store, { key, rows: out });
  return out;
}

registerNoticeSource('schema-checks', (store, person, now) => {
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
