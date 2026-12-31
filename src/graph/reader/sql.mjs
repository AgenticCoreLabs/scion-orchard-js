// The reader of database files (.sql, .ddl): the tables, their columns, and what they hang on.
//
//   CREATE TABLE / VIEW            -> 'table'   qual "orders"
//   a column of it                 -> 'column'  qual "orders.customer_id"
//   (also a column that ALTER TABLE ... ADD brings, in the file that adds it)
//   REFERENCES, FOREIGN KEY        -> ref 'key-to'    column -> table (as: the column there)
//   a name such as customer_id     -> ref 'key-name'  column -> each table name it may mean
//   the tables a view reads        -> ref 'sql'       from the view
//   SELECT, INSERT, UPDATE, …      -> ref 'sql'       from the file
//   -- @business-def a.b: text     -> ref 'defines'   for a table or column of another file
//
// graph/schema-parse.mjs reads the text; graph/channels.mjs makes the links.

import { keyNameTables, columnSig, foreignOf, parseSchema, tableSig } from '../schema-parse.mjs';
import { clip, collector, sqlTables } from './tokens.mjs';

export const LANGUAGE = 'sql';
export const EXTENSIONS = ['.sql', '.ddl'];

export function read(text, { path } = {}) {
  const source = typeof text === 'string' ? text : '';
  const c = collector(source, path);
  try {
    readSql(source, c);
  } catch (err) {
    c.problem(0, `the reader stopped: ${clip(String(err && err.message ? err.message : err), 120)}`);
  }
  return c.done();
}

function readSql(source, c) {
  const got = parseSchema(source);
  for (const t of got.tables) {
    let parent = null;
    if (t.here) {
      const piece = c.piece({ kind: 'table', name: t.name, start: t.pos, end: t.end, sig: tableSig(t), exported: true });
      parent = piece.qual;
      c.ref('table', piece.qual, t.name, t.pos);
      for (const s of t.sources) c.ref('sql', piece.qual, s.name, s.pos);
    }
    for (const col of t.columns) {
      const piece = c.piece({ kind: 'column', name: col.name, qual: `${t.name}.${col.name}`, parent, start: col.pos, end: col.end, sig: columnSig(t, col), exported: true });
      const to = foreignOf(t, col.name);
      if (to) c.ref('key-to', piece.qual, to.table, col.pos, { as: to.column });
      else for (const name of keyNameTables(col.name)) if (name !== t.name.toLowerCase()) c.ref('key-name', piece.qual, name, col.pos, { on: col.name });
    }
  }
  for (const d of got.defs) c.ref('defines', '', d.table, d.pos, { as: d.column });
  for (const o of got.others) for (const hit of sqlTables(source.slice(o.pos, o.end))) c.ref('sql', '', hit.name, o.pos);
  if (got.stopped) c.problem(0, 'this file holds more tables than the reader looks at; the rest is left out');
}
