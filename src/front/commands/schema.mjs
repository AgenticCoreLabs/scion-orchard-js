// The commands of the database of the company:
//   schema list            the tables of the store, what they mean and who vouches for them
//   schema show TABLE      one table: columns, meaning, relations, the code that uses it
//   schema certify TABLE   a person vouches for what "schema show" says about a table
//   schema uncertify TABLE that word is taken back
//
// graph/schema.mjs says how a table is read and where its meaning comes from.

import '../../graph/schema.mjs';
import { LIMIT, LINE, REASON, WHO, arg, day, table, textId } from './kit.mjs';

const TABLE = arg('table', 'the name of the table, such as orders');
const GRAPH = { group: 'graph', store: 'write', key: true };
const line = (input) => input.line || 'main';

const vouchText = (c) => (c.state === 'no' ? 'nobody has checked it yet' : `${c.state === 'yes' ? 'checked' : 'OUT OF DATE: checked before it changed,'} by ${c.by || 'a person'} on ${day(c.at)}`);
const early = (d) => (d.stopped ? ['There are more database files than one question looks at; the rest is left out.'] : []);

function listText(d) {
  if (!d.tables.length) return ['No tables that you may read. Orchard finds them in .sql and .ddl files, and in the CREATE TABLE texts of your programs.', ...early(d)].join('\n');
  const rows = d.tables.map((t) => [t.name, t.kind, t.columns, t.certified, t.personal ? 'yes' : '-', `${t.path}:${t.line}`, t.meaning || '-']);
  return [...table(['name', 'kind', 'columns', 'checked', 'personal data', 'file', 'meaning'], rows), ...(d.leftOut ? [`${d.leftOut} more tables left out (a limit was reached).`] : []), ...early(d)].join('\n');
}

function showText(d) {
  const out = [`${d.kind} ${d.name}${d.bridge ? '  (joins other tables)' : ''}`, `  meaning: ${d.meaning || 'none written yet (add a line above it: -- @business-def …)'}`, `  checked: ${vouchText(d.certified)}`, `  file: ${d.files.map((f) => `${f.path}:${f.line}`).join(', ')}`];
  if (d.reads.length) out.push(`  made from: ${d.reads.join(', ')}`);
  if (d.columns.length) {
    out.push('Columns:');
    const rows = d.columns.map((c) => [c.name, c.type || '-', [c.key ? 'key' : '', c.required && !c.key ? 'required' : '', c.unique && !c.key ? 'unique' : '', c.personal ? 'personal data' : ''].filter(Boolean).join(', ') || '-', c.to ? `${c.to.table}${c.to.column ? `.${c.to.column}` : ''} (${c.to.how})` : '-', c.meaning || '-']);
    out.push(...table(['name', 'type', 'rules', 'points to', 'meaning'], rows).map((r) => `  ${r}`));
  }
  const said = [['', d.definitions], ...d.columns.map((c) => [`${c.name}: `, c.definitions])].flatMap(([name, list]) => list.map((x) => `  ${name}${x.text}  (${x.path}:${x.line})`));
  if (said.length) out.push('Defined in other files:', ...said);
  if (d.metrics.length) out.push('Metrics:', ...d.metrics.map((m) => `  ${m.name} = ${m.formula}`));
  if (d.from.length) out.push('Pointed to by:', ...d.from.map((f) => `  ${f.table}.${f.column} (${f.how})`));
  out.push(...(d.usedBy.length ? ['Used by:', ...d.usedBy.map((u) => `  ${u.place}  (${u.kind}, line ${u.line})`)] : ['No code that the graph knows uses it.']));
  if (d.leftOut) out.push(`  ${d.leftOut} more left out (a limit was reached).`);
  return [...out, ...early(d)].join('\n');
}

function vouch(input, env, yes) {
  const why = textId(env, input.reason, 'the reason', { min: 3 });
  const d = env.ask('schema.show', { line: line(input), table: input.table });
  return env.act('schema-certify', { table: d.name, path: d.files[0].path, mark: new Uint8Array(Buffer.from(d.mark, 'hex')), yes, why });
}

export const ROWS = [
  {
    ...GRAPH,
    name: 'schema list',
    who: WHO.key,
    summary: 'See the database tables of the store: what each means, where it is made, whether it holds personal data, and whether a person has checked it.',
    options: [LINE, LIMIT],
    run: (input, env) => env.ask('schema.list', { line: line(input), ...(input.limit ? { limit: input.limit } : {}) }),
    text: listText,
  },
  {
    ...GRAPH,
    name: 'schema show',
    who: WHO.key,
    summary: 'See one database table: its business meaning, its columns, the tables it points to and that point to it, its metrics, and the code that uses it.',
    args: [TABLE],
    options: [LINE],
    run: (input, env) => env.ask('schema.show', { line: line(input), table: input.table }),
    text: showText,
  },
  {
    ...GRAPH,
    name: 'schema certify',
    who: WHO.builder,
    summary: 'Vouch for a table: you have read what "schema show" says about it and it is right. The check goes out of date by itself when the table or its meaning changes. An AI actor cannot do this.',
    args: [TABLE],
    options: [LINE, REASON],
    run: (input, env) => vouch(input, env, true),
    text: (d) => `Recorded (${d.id}): you vouch for the table ${d.table}.`,
  },
  {
    ...GRAPH,
    name: 'schema uncertify',
    who: WHO.builder,
    summary: 'Take back the word that a table is checked.',
    args: [TABLE],
    options: [LINE, REASON],
    run: (input, env) => vouch(input, env, false),
    text: (d) => `Recorded (${d.id}): nobody vouches for the table ${d.table} now.`,
  },
];
