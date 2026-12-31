// THE READABLE VIEW OF A STORE ON THIS COMPUTER.
//
// A command that reads files, names of files or changed lines of a line straight from the
// store folder of this computer (file show, file list, history, blame, checkout, …) gets
// what it may hand out through this one place. Nothing else decides a read on this computer.
//
// The rule:
//   1. While the store has NO right and NO restricted mark (none was ever set), the view is
//      open: every path passes, no key is needed, nothing is written. A store of one person,
//      and every store before its first right, works as plainly as before.
//   2. From the first right or restricted mark on, the view is made with the key of the
//      person who runs the command, and EVERY path goes through the one read check
//      (door/reading.mjs), as the point { kind: 'file', id: the path }: the same rules that
//      the server asks for a clone. A path the key may not read is not shown, not listed,
//      not counted and not searched; its lines are in no diff and no blame.
//   3. Each path that is judged is one row of the access log of the store: a read, or a
//      refusal (also when the path was only cut out of a list). A path is judged once for
//      each command, however often the command meets it.
//
//   guardedStore(store)                 -> true once a right or a restricted mark was set
//   openLocalView(store, keyId, now)    -> the view of this key (the open view while the
//                                          store is not guarded); it is remembered for the
//                                          store until it is closed
//   viewOf(store)                       -> the view that was opened for this store, or the
//                                          open view (the server, a command that writes:
//                                          they are checked by the door and by the asks)
//
// A view:
//   guarded        false for the open view
//   sees(path)     true / false: may this path be shown? (a row of the log, once)
//   file(path)     the path, or a refusal with NOT_ALLOWED (the refusal is written down
//                  before it is told)
//   keep(list, pathOf)   the entries of a list whose path may be shown (pathOf: how an
//                  entry names its path; default: its field "path"). An entry with no path
//                  stays.
//   told(c)        { any, all, files }: what may be told of a change, or of one that is
//                  offered (its author and its entries). files: how many of its files may be
//                  shown; any: at least one; all: every one. Who made it is told with "any",
//                  its reason only with "all", because a reason speaks of every file of the
//                  change. The own changes of the reader are told in full.
//   close()        writes the rows of this command into the access log. A command hands out
//                  its answer only after close() came back.

import { fail } from '../base/errors.mjs';
import { builderOfKey } from '../truth/people.mjs';
import { registerOf } from '../truth/registry.mjs';
import { marksOf } from '../truth/restricted.mjs';
import { rightsSet } from '../truth/rights.mjs';
import { openReader } from './reading.mjs';

const views = new WeakMap(); // store -> the view opened for the command that runs now

export function guardedStore(store) {
  return rightsSet(store) || marksOf(store, { all: true }).length > 0;
}

const OPEN = Object.freeze({
  guarded: false,
  sees: () => true,
  file: (path) => path,
  keep: (list) => list,
  told: (c) => ({ any: true, all: true, files: c.entries.length }),
  close() {},
});

// The words that stand in the place of what is not told.
export const REASON_CLOSED = '(the reason is not shown: this change also touches files your key may not read)';
export const CHANGE_CLOSED = '(a change of files your key may not read)';

export function viewOf(store) {
  return views.get(store) || OPEN;
}

export function openLocalView(store, keyId, now) {
  if (!guardedStore(store)) return OPEN;
  // A key this store does not know, a revoked one, or an offboarded builder reads nothing.
  const who = registerOf(store).live(keyId);
  const builder = builderOfKey(store, who.id);
  if (builder && builder.off) fail('NOT_ALLOWED', `the builder for key "${who.name}" is switched off`);
  const reader = openReader(store, who, now);
  const judged = new Map(); // path -> true / false
  const pointOf = (path) => ({ kind: 'file', id: path });
  const sees = (path) => {
    if (typeof path !== 'string' || !path) return true;
    let ok = judged.get(path);
    if (ok === undefined) {
      ok = reader.filter([pointOf(path)], { noteCut: true }).length === 1;
      judged.set(path, ok);
    }
    return ok;
  };
  // A change of the reader: signed by a key of the same person. An AI actor knows as its own
  // only what its own key signed; what its builder did is under its grant like all the rest.
  const own = (author) => author === who.id || (who.kind === 'person' && registerOf(store).personOf(author) === who.person);
  const view = Object.freeze({
    guarded: true,
    sees,
    told(c) {
      const files = c.entries.filter((e) => sees(e.path)).length;
      const mine = own(c.author);
      return { any: mine || files > 0 || !c.entries.length, all: mine || files === c.entries.length, files };
    },
    file(path) {
      if (judged.get(path) !== true) {
        reader.read(pointOf(String(path)));
        judged.set(path, true);
      }
      return path;
    },
    keep: (list, pathOf = (entry) => entry.path) => list.filter((entry) => sees(pathOf(entry))),
    close() {
      views.delete(store);
      reader.close();
    },
  });
  views.set(store, view);
  return view;
}
