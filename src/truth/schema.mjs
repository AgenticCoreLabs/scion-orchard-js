// The meaning of a database table, checked by a person. This file reads and judges; the
// door writes (door/schema.mjs).
//
//   schema-certify { table, path, mark, yes, why }
//     table  the name of the table, as the database file writes it
//     path   the database file that makes it
//     mark   32 bytes: the hash of what was checked (columns, keys, meanings, metrics, the
//            query of a view: graph/schema.mjs markOf)
//     yes    true: a person checked it and it is right; false: that word is taken back
//     why    the id of the content that holds the typed reason
//
//   certifiedTable(store, name) -> { id, table, path, mark, who, at, why } | null
//   certifiedTables(store)      -> [the same]   every table somebody vouches for
//
// The newest record of a table is the one in force. When the table changes, its mark is
// another one, and the check is out of date by itself: nobody has to take it back.

import { ledgerMemory } from './ledger.mjs';

export const SCHEMA_CERTIFY = 'schema-certify';
export const TABLE_NAME_MAX = 200;

const stateOf = ledgerMemory(
  'schema',
  () => ({ tables: new Map() }),
  (state, e) => {
    if (e.kind !== SCHEMA_CERTIFY) return;
    const p = e.payload;
    if (typeof p.table !== 'string' || typeof p.path !== 'string' || typeof p.yes !== 'boolean' || !(p.mark instanceof Uint8Array)) return;
    const key = p.table.toLowerCase();
    if (!p.yes) state.tables.delete(key);
    else state.tables.set(key, { id: e.id, table: p.table, path: p.path, mark: Buffer.from(p.mark).toString('hex'), who: e.who, at: e.at, why: p.why instanceof Uint8Array ? Buffer.from(p.why) : null });
  },
);

export function certifiedTable(store, name) {
  if (store.records.head('schema').seq === 0) return null;
  const row = stateOf(store).tables.get(String(name).toLowerCase());
  return row ? { ...row } : null;
}

export function certifiedTables(store) {
  if (store.records.head('schema').seq === 0) return [];
  return [...stateOf(store).tables.values()].map((row) => ({ ...row }));
}
