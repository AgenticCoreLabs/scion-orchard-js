// The commands of the business words of the company:
//   term list            the words, what they mean, who owns them and whether they are checked
//   term show TERM       one word: its meaning, its owner, the tables and code it names
//   term certify TERM    its owner says that the page is right
//   term uncertify TERM  that word is taken back
//
// truth/terms.mjs says how the page of a word is written, graph/terms.mjs what a check covers.

import '../../graph/terms.mjs';
import { fail } from '../../base/errors.mjs';
import { LINE, REASON, WHO, arg, day, table, textId } from './kit.mjs';

const TERM = arg('term', 'the business word, such as "active customer"');
const GRAPH = { group: 'graph', store: 'write', key: true };
const line = (input) => input.line || 'main';

const vouchText = (c) => (c.state === 'no' ? 'nobody has checked it yet' : `${c.state === 'yes' ? 'checked' : 'OUT OF DATE: checked before it changed,'} by ${c.by || 'a person'} on ${day(c.at)}`);

function listText(d) {
  if (!d.terms.length) return 'No business words that you may read. Write a page for one in the folder terms/, such as terms/active-customer.md, with the keys term, owner, tables and code between two "---" lines and the meaning below them.';
  return table(['word', 'owner', 'checked', 'page', 'meaning'], d.terms.map((t) => [t.term, t.owner || '-', t.problems.length ? `${t.certified} (has a problem)` : t.certified, t.path, t.meaning || '-'])).join('\n');
}

function showText(d) {
  const out = [d.term, `  meaning: ${d.meaning || 'none written yet'}`, `  owner: ${d.owner || 'nobody'}`, `  checked: ${vouchText(d.certified)}`, `  page: ${d.path}`];
  for (const [kind, title] of [['table', 'Held in:'], ['code', 'Worked out by:']]) {
    const links = d.links.filter((l) => l.kind === kind);
    if (links.length) out.push(title, ...links.map((l) => `  ${l.name}  ${l.there ? `(${l.path}:${l.line})` : '(not there, or not yours to read)'}`));
  }
  if (d.problems.length) out.push('It cannot be checked while:', ...d.problems.map((p) => `  ${p}`));
  return out.join('\n');
}

function vouch(input, env, yes) {
  const why = textId(env, input.reason, 'the reason', { min: 3 });
  const d = env.ask('term.show', { line: 'main', term: input.term });
  if (yes && !d.mark) fail('NOT_ALLOWED', `"${d.term}" cannot be checked: ${d.problems.join('; ')}`);
  return env.act('term-certify', { term: d.term, path: d.path, mark: d.mark ? new Uint8Array(Buffer.from(d.mark, 'hex')) : new Uint8Array(32), yes, why });
}

export const ROWS = [
  {
    ...GRAPH,
    name: 'term list',
    who: WHO.key,
    summary: 'See the business words of the company, such as "active customer": what each means, who owns it, and whether its owner has checked it.',
    options: [LINE],
    run: (input, env) => env.ask('term.list', { line: line(input) }),
    text: listText,
  },
  {
    ...GRAPH,
    name: 'term show',
    who: WHO.key,
    summary: 'See one business word: its meaning, its owner, the tables that hold it, the code that works it out, and whether its check still holds.',
    args: [TERM],
    options: [LINE],
    run: (input, env) => env.ask('term.show', { line: line(input), term: input.term }),
    text: showText,
  },
  {
    ...GRAPH,
    name: 'term certify',
    who: 'the owner that the page of the word names, with their own key',
    summary: 'Say that a business word is right as "term show" shows it on the line main. The check goes out of date by itself when its page, a table it names or the code it names changes. An AI actor cannot do this.',
    args: [TERM],
    options: [REASON],
    run: (input, env) => vouch(input, env, true),
    text: (d) => `Recorded (${d.id}): you say that "${d.term}" is right.`,
  },
  {
    ...GRAPH,
    name: 'term uncertify',
    who: 'the owner that the page of the word names, with their own key',
    summary: 'Take back the word that a business word is checked.',
    args: [TERM],
    options: [REASON],
    run: (input, env) => vouch(input, env, false),
    text: (d) => `Recorded (${d.id}): nobody vouches for "${d.term}" now.`,
  },
];
