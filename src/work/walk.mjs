// Walks a folder on the disk and says which files in it are read: the ignore rules, the
// folders of the tools, the names that cannot be stored. It opens no store and writes nothing.
// (A file of its own, because both reading a folder in, read.mjs, and the record of which
// folder belongs to which line, folders.mjs, walk folders.)

import fs from 'node:fs';
import path from 'node:path';
import { byBytes } from '../base/paths.mjs';
import { IGNORE_FILES, ignoredBy, parseIgnore } from './ignore.mjs';

export const TOOL_FOLDERS = new Set(['.git', '.orchard']);
// The name a checkout writes a file under before it is renamed into its place.
export const LEFT_OVER = /\.orchard-[0-9]+\.tmp$/;
export const tmpNameOf = (full, pid) => `${full}.orchard-${pid}.tmp`;

// macOS can hand over a name in another Unicode form (NFD: "e" and a separate accent) than
// Windows and Linux use (NFC: one "é"). Its file system takes both forms as the same name,
// so on macOS the name is stored in the usual form, NFC, as Git does with
// core.precomposeUnicode; the file is still opened under its name on disk. On every other
// system a name is stored exactly as it is.
export const storeNameOf = (name, platform = process.platform) => (platform === 'darwin' ? name.normalize('NFC') : name);

// The text of a link as it is stored. Windows gives "\" between the parts of a path; a link
// that does not start at a drive is stored with "/", so that it means the same on every system.
export function linkText(full) {
  const raw = fs.readlinkSync(full, { encoding: 'buffer' });
  if (process.platform !== 'win32') return raw;
  const text = raw.toString('utf8');
  if (/^[A-Za-z]:|^\\\\/.test(text)) return raw; // a place on this machine: kept as it is
  return Buffer.from(text.replaceAll('\\', '/'), 'utf8');
}

// Walks the folder. Returns { items, ignored, skipped, emptyFolders, protectedDirs }.
//   items: [{ rel, full, kind: 'file' | 'link', stat }]   sorted by path bytes
export function walk(root, useGitignore) {
  const out = { items: [], ignored: [], skipped: [], emptyFolders: [], protectedDirs: [], ignoredDirs: [], ignoredFiles: new Set() };
  const readRules = (dirFull, dirRel, names) => {
    const rules = [];
    for (const name of IGNORE_FILES) {
      if (name === '.gitignore' && !useGitignore) continue;
      if (!names.some((e) => e.name === name && e.isFile())) continue; // not in this folder, or a link (never followed)
      try {
        rules.push(...parseIgnore(fs.readFileSync(path.join(dirFull, name), 'utf8'), dirRel ? `${dirRel}/${name}` : name, dirRel));
      } catch {
        // no such file in this folder
      }
    }
    return rules;
  };
  let base = [];
  if (useGitignore) {
    try {
      base = parseIgnore(fs.readFileSync(path.join(root, '.git', 'info', 'exclude'), 'utf8'), '.git/info/exclude', '');
    } catch {
      // no such file
    }
  }
  const visit = (dirFull, dirRel, inherited) => {
    let names;
    try {
      names = fs.readdirSync(dirFull, { withFileTypes: true });
    } catch (err) {
      out.skipped.push({ path: dirRel || '.', why: 'unreadable', detail: err.code || 'cannot list the folder' });
      out.protectedDirs.push(dirRel);
      return 1; // not "empty": nothing is known about what is in it
    }
    const own = readRules(dirFull, dirRel, names);
    const rules = own.length ? [...inherited, ...own] : inherited;
    let kept = 0;
    const storeNames = new Set(); // the names of this folder as they are stored
    for (const entry of names.sort((a, b) => byBytes(a.name, b.name))) {
      const name = entry.name.isWellFormed() ? storeNameOf(entry.name) : entry.name;
      const rel = dirRel ? `${dirRel}/${name}` : name;
      const full = path.join(dirFull, entry.name);
      if (storeNames.has(name)) {
        // Only where names are put in the usual form: a disk that is not the Mac's own can
        // hold both forms of one name. Neither is guessed at: the second is left out.
        out.skipped.push({ path: rel, why: 'bad-name', detail: 'two names in this folder are the same letters in two Unicode forms' });
        out.protectedDirs.push(rel);
        kept += 1;
        continue;
      }
      storeNames.add(name);
      if (!dirRel && TOOL_FOLDERS.has(entry.name.toLowerCase())) {
        // The tools' own folders are never read. Under their usual names that goes without
        // saying; under another spelling it is said.
        if (!TOOL_FOLDERS.has(entry.name)) out.ignored.push({ path: `${entry.name}/`, by: '(a folder of the tools)', pattern: entry.name.toLowerCase() });
        continue;
      }
      if (!entry.name.isWellFormed() || entry.name.includes('\0')) {
        out.skipped.push({ path: rel.toWellFormed(), why: 'bad-name', detail: 'the name is not well-formed text' });
        kept += 1;
        continue;
      }
      let stat;
      try {
        stat = fs.lstatSync(full, { bigint: true });
      } catch (err) {
        // Nothing is known about it. What the store holds under this name (a file, or a
        // whole folder) stays as it is.
        out.skipped.push({ path: rel, why: 'unreadable', detail: err.code || 'cannot look at it' });
        out.protectedDirs.push(rel);
        kept += 1;
        continue;
      }
      const isDir = stat.isDirectory();
      // What a checkout that was cut short left of a file it was writing. Never a file of
      // the project; the next checkout takes it away.
      if (!isDir && LEFT_OVER.test(entry.name)) {
        out.ignored.push({ path: rel, by: '(left by a checkout that was cut short)', pattern: '*.orchard-<number>.tmp' });
        out.ignoredFiles.add(rel);
        kept += 1;
        continue;
      }
      const rule = ignoredBy(rules, rel, isDir);
      if (rule) {
        out.ignored.push({ path: isDir ? `${rel}/` : rel, by: `${rule.file}:${rule.line}`, pattern: rule.pattern });
        if (isDir) out.ignoredDirs.push(rel);
        else out.ignoredFiles.add(rel);
        kept += 1;
        continue;
      }
      if (isDir) {
        const inside = visit(full, rel, rules);
        if (inside === 0) out.emptyFolders.push(rel); // nothing in it, or only folders with nothing in them
        kept += inside;
      } else if (stat.isSymbolicLink()) {
        out.items.push({ rel, full, kind: 'link', stat });
        kept += 1;
      } else if (stat.isFile()) {
        out.items.push({ rel, full, kind: 'file', stat });
        kept += 1;
      } else {
        out.skipped.push({ path: rel, why: 'not-a-file', detail: 'a device, a pipe or a socket' });
        out.protectedDirs.push(rel); // a file the store holds under this name stays
        kept += 1;
      }
    }
    return kept;
  };
  visit(root, '', base);
  out.items.sort((a, b) => byBytes(a.rel, b.rel));
  return out;
}
