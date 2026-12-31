// The door of the business words: the owner of a word says that its page is right, or takes
// that back (truth/terms.mjs says what a page and the record hold).
//
// Signed by the person the page names as the owner, with their own key: never by the key of
// an AI actor or a machine, and by nobody else, also not by a person who may write the page.
// The page is read here, as it stands on the line main, so the owner is never what a client says.

import { fail } from '../base/errors.mjs';
import { grayOf } from '../truth/gray.mjs';
import { readRef } from '../truth/refs.mjs';
import { TERM_CERTIFY, certifiedTerm, goodTerm, readTermPage, termKey } from '../truth/terms.mjs';
import { defineAct } from './acts.mjs';
import { plainWords } from './door.mjs';
import { couldRead } from './reading.mjs';

const MAX_PAGE = 1024 * 1024;

function pageAt(store, path) {
  const ref = readRef(store, 'main');
  const e = ref && ref.target ? store.trees.get(store.rootOf(ref.target), path) : null;
  if (!e || typeof e.hash !== 'string' || !e.hash.startsWith('f_') || grayOf(store, e.hash)) return null;
  const size = store.content.sizeOf(e.hash);
  const bytes = size !== null && size <= MAX_PAGE ? store.content.get(e.hash) : null;
  return bytes ? readTermPage(Buffer.from(bytes).toString('utf8')) : null;
}

defineAct(TERM_CERTIFY, {
  log: 'schema',
  fields: ['term', 'path', 'mark', 'yes', 'why'],
  by: 'builder',
  run(ctx) {
    const { term, path, mark, yes, why } = ctx.payload;
    if (typeof term !== 'string' || !goodTerm(term)) fail('USAGE', 'a business word is named by its words, with no comma and no bracket');
    if (typeof path !== 'string' || !path) fail('USAGE', 'the page of the word is needed');
    plainWords(term, 'the business word', ctx.store);
    if (!(mark instanceof Uint8Array) || mark.length !== 32) fail('USAGE', 'the mark of a business word is 32 bytes');
    if (typeof yes !== 'boolean') fail('USAGE', 'a check says yes (true) or is taken back (false)');
    const page = pageAt(ctx.store, path);
    if (!page || termKey(page.term) !== termKey(term) || !couldRead(ctx.store, ctx.who.person, { kind: 'file', id: path }, ctx.now)) fail('UNKNOWN', `there is no page of the business word "${term}" at that place that you may read`);
    if (page.owner !== ctx.who.person) fail('NOT_ALLOWED', page.owner ? `"${page.term}" is checked by its owner, ${page.owner}; you are ${ctx.who.person}` : `the page of "${page.term}" names no owner; add the key "owner" to it first`);
    if (!yes && !certifiedTerm(ctx.store, term)) fail('UNKNOWN', `nobody vouches for "${page.term}" now; there is nothing to take back`);
    ctx.contentId(why, 'the reason of the check');
    return { result: { term: page.term, path, yes } };
  },
});
