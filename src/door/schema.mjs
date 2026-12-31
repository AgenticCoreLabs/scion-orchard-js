// The door of the database meanings: a person says that what Orchard shows about a table is
// right, or takes that word back (truth/schema.mjs says what the record holds).
//
// Signed by a builder with their own key, never by the key of an AI actor or a machine: an
// AI may read and use the meaning of a table, it may not vouch for it. The builder must be
// allowed to write the file the table stands in.

import { fail } from '../base/errors.mjs';
import { placeProblem } from '../truth/nodes.mjs';
import { SCHEMA_CERTIFY, TABLE_NAME_MAX, certifiedTable } from '../truth/schema.mjs';
import { defineAct } from './acts.mjs';
import { plainWords } from './door.mjs';
import { checkWrite } from './reading.mjs';

defineAct(SCHEMA_CERTIFY, {
  log: 'schema',
  fields: ['table', 'path', 'mark', 'yes', 'why'],
  by: 'builder',
  run(ctx) {
    const { table, path, mark, yes, why } = ctx.payload;
    if (typeof table !== 'string' || !table || table.length > TABLE_NAME_MAX) fail('USAGE', `a table is named by its name, at most ${TABLE_NAME_MAX} characters`);
    const problem = placeProblem([path, table]);
    if (problem) fail('USAGE', problem);
    plainWords(table, 'the name of the table', ctx.store);
    plainWords(path, 'the path of the table', ctx.store);
    if (!(mark instanceof Uint8Array) || mark.length !== 32) fail('USAGE', 'the mark of a table is 32 bytes');
    if (typeof yes !== 'boolean') fail('USAGE', 'a check says yes (true) or is taken back (false)');
    checkWrite(ctx.store, ctx.who, path, ctx.now);
    if (!yes && !certifiedTable(ctx.store, table)) fail('UNKNOWN', `nobody vouches for the table "${table}" now; there is nothing to take back`);
    ctx.contentId(why, 'the reason of the check');
    return { result: { table, path, yes } };
  },
});
