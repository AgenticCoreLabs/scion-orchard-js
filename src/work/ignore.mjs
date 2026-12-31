// Ignore rules: what a read of a folder leaves out.
//
// The rules are those of Git's ignore files, so a read skips what Git skips:
//   - one pattern per line; an empty line or a line that starts with "#" is no pattern;
//   - "!" in front takes a path back in; a later pattern wins over an earlier one;
//   - "/" in front, or anywhere inside, ties the pattern to the folder of its ignore file;
//     without one it names a file or folder at any depth below;
//   - "/" at the end matches folders only;
//   - "*" is any run of characters but "/"; "?" is one; "[a-z]" is one of a set;
//     "**/" in front is "in any folder"; "/**" at the end is "everything inside";
//     "/**/" is "any folders, or none, in between";
//   - what lies inside an ignored folder cannot be taken back in.
// Read in every folder: ".gitignore", then ".orchardignore" (so it wins); and once, with the
// lowest rank, ".git/info/exclude". Git's own files for one machine (the excludes file of the user)
// are not read, and letter case always counts: a read gives the same answer on every machine.

import fs from 'node:fs';
import path from 'node:path';

export const IGNORE_FILES = Object.freeze(['.gitignore', '.orchardignore']);

// The named sets Git knows inside square brackets, such as [[:digit:]].
const CLASSES = {
  alnum: 'A-Za-z0-9',
  alpha: 'A-Za-z',
  blank: ' \\t',
  cntrl: '\\x00-\\x1f\\x7f',
  digit: '0-9',
  graph: '\\x21-\\x7e',
  lower: 'a-z',
  print: '\\x20-\\x7e',
  punct: '!-\\/:-@\\[-`{-~',
  space: ' \\t\\n\\v\\f\\r',
  upper: 'A-Z',
  xdigit: '0-9A-Fa-f',
};

// One character inside the brackets of a regular expression, whatever it is.
const inSet = (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`;

// Reads the set that starts at pattern[at] === "[". Returns { re, end } (end: the place after
// the closing "]"), or null when there is no closing bracket.
// The expression is always a valid one: an odd set, such as "[z-a]", must not switch off the
// other patterns of its file.
function bracket(pattern, at) {
  const n = pattern.length;
  let j = at + 1;
  let negate = false;
  if (pattern[j] === '!' || pattern[j] === '^') {
    negate = true;
    j += 1;
  }
  const parts = []; // { ch, dash } or { set }; dash: a "-" that can make a range
  let first = true;
  for (; j < n; first = false) {
    const ch = pattern[j];
    if (ch === ']' && !first) {
      let body = '';
      for (let k = 0; k < parts.length; k++) {
        const [a, dash, b] = [parts[k], parts[k + 1], parts[k + 2]];
        body += a.set || inSet(a.ch);
        if (a.set || !dash || !dash.dash || !b || b.set) continue;
        if (a.ch <= b.ch) body += `-${inSet(b.ch)}`; // "z-a" holds "z" alone, as in Git
        k += 2;
      }
      return { re: `(?!/)[${negate ? '^' : ''}${body}]`, end: j + 1 };
    }
    if (ch === '[' && pattern[j + 1] === ':') {
      const close = pattern.indexOf(':]', j + 2);
      const name = close > 0 ? pattern.slice(j + 2, close) : '';
      if (CLASSES[name]) {
        parts.push({ set: CLASSES[name] });
        j = close + 2;
        continue;
      }
    }
    if (ch === '\\' && j + 1 < n) {
      parts.push({ ch: pattern[j + 1] }); // an escaped character stands for itself
      j += 2;
      continue;
    }
    parts.push({ ch, dash: ch === '-' });
    j += 1;
  }
  return null;
}

// One pattern as a list of steps, and the answer whether a path fits (relative to the folder
// of the ignore file). Each step moves on ALL the places of the path that can be reached so
// far, so a path is read at most once for each step. (A regular expression tries the ways one
// after the other instead: a few "*" in one crafted line made it run for hours.)
//   { text }  exactly this text          { set }  one character, as the expression says
//   'one'     one character but "/"      'run'    any characters but "/", or none
//   'dirs'    any folders, or none       'rest'   everything
function patternOf(pattern, anchored) {
  const steps = [];
  const plain = (ch) => {
    const last = steps[steps.length - 1];
    if (last && last.text !== undefined) last.text += ch;
    else steps.push({ text: ch });
  };
  const run = () => {
    if (steps[steps.length - 1] !== 'run') steps.push('run');
  };
  let i = 0;
  const n = pattern.length;
  while (i < n) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        const before = i === 0 || pattern[i - 1] === '/';
        const after = pattern[i + 2];
        if (before && after === '/') {
          steps.push('dirs'); // "**/"
          i += 3;
          continue;
        }
        if (before && after === undefined) {
          steps.push('rest'); // "/**" at the end
          i += 2;
          continue;
        }
        run(); // "**" elsewhere is "*"
        i += 2;
        continue;
      }
      run();
      i += 1;
    } else if (ch === '?') {
      steps.push('one');
      i += 1;
    } else if (ch === '[') {
      const set = bracket(pattern, i);
      if (!set) {
        plain('['); // no closing bracket: a plain "["
        i += 1;
      } else {
        steps.push({ set: new RegExp(`^${set.re}$`, 's') });
        i = set.end;
      }
    } else if (ch === '\\' && i + 1 < n) {
      plain(pattern[i + 1]);
      i += 2;
    } else {
      plain(ch);
      i += 1;
    }
  }
  return { test: (rel) => fits(steps, rel, anchored) };
}

// at: the places reached so far, in rising order, each once.
function fits(steps, rel, anchored) {
  const n = rel.length;
  let at = [0];
  if (!anchored) for (let k = rel.indexOf('/'); k >= 0; k = rel.indexOf('/', k + 1)) at.push(k + 1);
  for (const step of steps) {
    const next = [];
    if (step === 'run') {
      let done = -1; // the last place that is in next
      for (const from of at) {
        if (from <= done) continue;
        for (done = from; ; done++) {
          next.push(done);
          if (done >= n || rel[done] === '/') break;
        }
      }
    } else if (step === 'dirs') {
      let k = 0;
      let open = false; // a folder name that began at a reached place is being read
      for (let place = 0; place <= n; place++) {
        const ended = open && rel[place - 1] === '/' && rel[place - 2] !== '/' && place >= 2;
        const reached = at[k] === place || ended;
        if (at[k] === place) k += 1;
        if (reached) next.push(place);
        if (place > 0 && rel[place - 1] === '/') open = reached;
        else open = open || reached;
      }
    } else if (step === 'rest') {
      for (let place = at[0]; place <= n; place++) next.push(place);
    } else if (step === 'one') {
      for (const from of at) if (from < n && rel[from] !== '/') next.push(from + 1);
    } else if (step.set) {
      for (const from of at) if (from < n && step.set.test(rel[from])) next.push(from + 1);
    } else {
      for (const from of at) if (rel.startsWith(step.text, from)) next.push(from + step.text.length);
    }
    if (!next.length) return false;
    at = next;
  }
  return at[at.length - 1] === n;
}

// The patterns of one ignore file. file: its path (for messages); dir: the folder it rules,
// relative to the root that is read, "" for the root itself.
// Returns [{ re, negate, dirOnly, dir, file, line, pattern }].
export function parseIgnore(text, file, dir = '') {
  const rules = [];
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    let line = lines[n];
    if (line === '' || line.startsWith('#')) continue;
    // Spaces at the end do not count, unless a backslash keeps them.
    // (Only spaces: Git keeps a tab at the end as part of the name.)
    line = line.replace(/(?<!\\) +$/, '').replace(/\\( )$/, '$1');
    if (line === '') continue;
    let negate = false;
    if (line.startsWith('!')) {
      negate = true;
      line = line.slice(1);
    } else if (line.startsWith('\\!') || line.startsWith('\\#')) line = line.slice(1);
    let dirOnly = false;
    if (line.endsWith('/')) {
      dirOnly = true;
      line = line.replace(/\/+$/, '');
    }
    if (line === '') continue;
    const anchored = line.includes('/');
    const body = line.startsWith('/') ? line.slice(1) : line;
    if (body === '') continue;
    rules.push({ re: patternOf(body, anchored), negate, dirOnly, dir, file, line: n + 1, pattern: lines[n] });
  }
  return rules;
}

// Decides for one path. rules: every pattern that rules over it, weakest first (the root's
// files before the files of deeper folders; ".gitignore" before ".orchardignore").
// rel: the path relative to the root that is read. Returns the pattern that decides it
// (a rule object, to say why), or null when the path is not ignored.
export function ignoredBy(rules, rel, isDir) {
  const r = decidingRule(rules, rel, isDir);
  return r && !r.negate ? r : null;
}

// The pattern that decides a path, also when it takes the path back in ("!"), or null.
function decidingRule(rules, rel, isDir) {
  for (let i = rules.length - 1; i >= 0; i--) {
    const r = rules[i];
    if (r.dirOnly && !isDir) continue;
    const local = r.dir === '' ? rel : rel.startsWith(`${r.dir}/`) ? rel.slice(r.dir.length + 1) : null;
    if (local === null) continue;
    if (r.re.test(local)) return r;
  }
  return null;
}

// Returns true when the path `rel` (relative to `root`, with "/" separators)
// would be skipped by a read of `root`. A simple boolean alternative to
// `whyIgnored` for call sites that only need the yes/no answer.
// Accepts the same `opts` as `whyIgnored` (gitignore, isDir).
export function isIgnored(root, rel, opts = {}) {
  return whyIgnored(root, rel, opts).ignored;
}

// Which rule made the reading skip a path ("skipped show"), as
// "git check-ignore -v" says it: the ignore file, the line and the pattern that decided.
// The rules are read as a read of the folder reads them (read.mjs walk): ".git/info/exclude"
// first, then in each folder from the root down ".gitignore" and ".orchardignore"; what lies
// inside an ignored folder is ignored by the rule of that folder.
//   root  the working folder; rel: the path in it, with "/"
//   opts.gitignore  false: ".gitignore" files do not count (as "orchard read --no-gitignore")
//   opts.isDir      whether the path is a folder (default: looked at on disk)
// Returns { path, ignored, file, line, pattern, folder } (folder: the ignored folder it lies
// in, when it is not the path itself), or { path, ignored: false, takenBack?: { file, line,
// pattern } } when a "!" pattern took it back in, or { path, ignored: true, tool: true } for
// the folders of the tools (".git", ".orchard"), which are never read.
export function whyIgnored(root, rel, opts = {}) {
  const useGitignore = opts.gitignore !== false;
  const parts = String(rel).replaceAll('\\', '/').split('/').filter((p) => p !== '' && p !== '.');
  const clean = parts.join('/');
  if (!parts.length) return { path: '', ignored: false };
  if (['.git', '.orchard'].includes(parts[0].toLowerCase())) return { path: clean, ignored: true, tool: true, file: null, line: null, pattern: parts[0], folder: parts.length > 1 ? parts[0] : null };
  const own = (dirFull, dirRel) => {
    const out = [];
    for (const name of IGNORE_FILES) {
      if (name === '.gitignore' && !useGitignore) continue;
      const file = path.join(dirFull, name);
      let stat;
      try {
        stat = fs.lstatSync(file);
      } catch {
        continue;
      }
      if (!stat.isFile()) continue;
      try {
        out.push(...parseIgnore(fs.readFileSync(file, 'utf8'), dirRel ? `${dirRel}/${name}` : name, dirRel));
      } catch {
        // not readable: as a read of the folder, it does not count
      }
    }
    return out;
  };
  let rules = [];
  if (useGitignore) {
    try {
      rules = parseIgnore(fs.readFileSync(path.join(root, '.git', 'info', 'exclude'), 'utf8'), '.git/info/exclude', '');
    } catch {
      rules = [];
    }
  }
  for (let i = 0; i < parts.length; i++) {
    const dirRel = parts.slice(0, i).join('/');
    rules = [...rules, ...own(path.join(root, ...parts.slice(0, i)), dirRel)];
    const sub = parts.slice(0, i + 1).join('/');
    const last = i === parts.length - 1;
    let isDir = true;
    if (last) {
      if (typeof opts.isDir === 'boolean') isDir = opts.isDir;
      else {
        try {
          isDir = fs.lstatSync(path.join(root, ...parts)).isDirectory();
        } catch {
          isDir = false;
        }
      }
    }
    const r = decidingRule(rules, sub, isDir);
    if (r && !r.negate) return { path: clean, ignored: true, file: r.file, line: r.line, pattern: r.pattern, folder: last ? null : sub };
    if (last) return r ? { path: clean, ignored: false, takenBack: { file: r.file, line: r.line, pattern: r.pattern } } : { path: clean, ignored: false };
  }
  return { path: clean, ignored: false };
}
