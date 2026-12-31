// One company, one setup file: how a company fits the program to its own way of working
// without changing the program.
//
//   company setup FILE         shows what the file would change; writes nothing
//   company setup FILE --yes   makes those changes, each through the act that every other
//                              command uses, so nothing passes a rule that a person could not
//   company show               the setup as it is now, in the form of the file
//
// The file (JSON; every part may be left out):
//   { "company": 1,
//     "rules":      { "votes.required": 2, "lines.guarded": ["main", "release/*"], … },
//     "login":      { "issuer": "https://login.example.com", "audience": "orchard" },
//     "teams":      ["backend", "legal"],
//     "models":     [{ "name": "local-llm", "kind": "inside", "address": "http://127.0.0.1:8080/ask" }],
//     "restricted": [{ "kind": "folder", "path": "salaries" }] }
//
// The file only adds and changes. What it does not name stays as it is; nothing is removed.
// It holds no key, no password and no token.

import fs from 'node:fs';
import path from 'node:path';
import { encode } from '../../base/enc.mjs';
import { fail } from '../../base/errors.mjs';
import { pathKinds } from '../../door/rights.mjs';
import { makeRules } from '../../door/request.mjs';
import { setRules } from '../../door/via.mjs';
import { isWord } from '../../truth/ledger.mjs';
import { MODEL_KINDS, addressProblem, isModelName, models } from '../../truth/models.mjs';
import { teams } from '../../truth/people.mjs';
import { registerOf } from '../../truth/registry.mjs';
import { marksOf } from '../../truth/restricted.mjs';
import { cleanPath } from '../../truth/rights.mjs';
import { CLASS_RULE, cleanRules, defaults, rulesOf } from '../../truth/rulebook.mjs';
import { WHO, arg, opt, textId } from './kit.mjs';

export const GROUP = { name: 'company', title: 'The setup of your company' };

const PARTS = ['company', 'rules', 'login', 'teams', 'models', 'restricted'];
const LOGIN = { issuer: 'login.issuer', audience: 'login.audience' };
const MAX_FILE = 1024 * 1024;
const same = (a, b) => encode(a).equals(encode(b));
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const only = (v, names, what) => {
  if (!plain(v)) fail('USAGE', `${what} is one object`);
  const odd = Object.keys(v).find((k) => !names.includes(k));
  if (odd !== undefined) fail('USAGE', `${what} knows no "${odd.slice(0, 40)}" (it knows: ${names.join(', ')})`);
};
const listOf = (v, what) => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 1000) fail('USAGE', `"${what}" is a list`);
  return v;
};

// The whole file is checked before the first change is made.
function readSetup(file) {
  let v;
  try {
    if (fs.statSync(file).size > MAX_FILE) fail('TOO_BIG', `the setup file is at most ${MAX_FILE} bytes`);
    v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    if (err.code === 'TOO_BIG') throw err;
    fail('USAGE', `the setup file ${file} does not hold one JSON object`);
  }
  only(v, PARTS, 'the setup file');
  if (v.company !== 1) fail('USAGE', 'the setup file starts with "company": 1 (the form of the file)');
  const rules = { ...(v.rules ?? {}) };
  if (v.rules !== undefined && !plain(v.rules)) fail('USAGE', '"rules" is one object of settings');
  if (v.login !== undefined) {
    only(v.login, Object.keys(LOGIN), '"login"');
    for (const [k, name] of Object.entries(LOGIN)) if (v.login[k] !== undefined) rules[name] = v.login[k];
  }
  const names = new Set();
  const once = (what, word) => {
    if (names.has(`${what} ${word}`)) fail('USAGE', `the setup file names the ${what} "${word}" twice`);
    names.add(`${what} ${word}`);
  };
  const teamList = listOf(v.teams, 'teams').map((t) => {
    if (!isWord(t)) fail('USAGE', 'a team is a short word, such as "backend"');
    once('team', t);
    return t;
  });
  const modelList = listOf(v.models, 'models').map((m) => {
    only(m, ['name', 'kind', 'address'], 'a model');
    if (!isModelName(m.name)) fail('USAGE', 'the name of a model is a short word, such as "local-llm" or "qwen2.5:1.5b"');
    if (!MODEL_KINDS.includes(m.kind)) fail('USAGE', `the model "${m.name}" is "inside" or "outside" the company`);
    const problem = typeof m.address === 'string' ? addressProblem(m.address) : 'a model needs its address';
    if (problem) fail('USAGE', `the model "${m.name}": ${problem}`);
    once('model', m.name);
    return m;
  });
  const marks = listOf(v.restricted, 'restricted').map((r) => {
    only(r, ['kind', 'path'], 'a restricted place');
    const at = cleanPath(r.path);
    if (!['folder', 'file'].includes(r.kind) || !at) fail('USAGE', 'a restricted place is { "kind": "folder" or "file", "path": "…" }');
    once(r.kind, at);
    return { kind: r.kind, path: at };
  });
  return { rules: cleanRules(rules), teams: teamList, models: modelList, restricted: marks };
}

// Every line of the file, with what stands now: [{ part, name, from, to, change, waits }].
// waits: a restricted place that is in no line yet. It is marked by a later run.
function planOf(store, want) {
  const now = rulesOf(store);
  const known = new Set(teams(store).map((t) => t.team));
  const byName = new Map(models(store).map((m) => [m.name, m]));
  const marks = new Set(marksOf(store).map((m) => `${m.kind} ${m.path}`));
  const row = (part, name, from, to, change, waits = false) => ({ part, name, from, to, change: change && !waits, waits });
  const missing = (r) => !marks.has(`${r.kind} ${r.path}`) && !pathKinds(store, null, r.path, null)[r.kind].length;
  const place = (m) => (m ? `${m.kind} ${m.address}` : null);
  return [
    ...want.teams.map((t) => row('teams', t, known.has(t), true, !known.has(t))),
    ...want.restricted.map((r) => row('restricted', `${r.kind} ${r.path}`, marks.has(`${r.kind} ${r.path}`), true, !marks.has(`${r.kind} ${r.path}`), missing(r))),
    ...want.models.map((m) => row('models', m.name, place(byName.get(m.name)), place(m), place(byName.get(m.name)) !== place(m))),
    ...Object.entries(want.rules).map(([k, v]) => row('rules', k, now[k], v, !same(now[k], v))),
  ];
}

const word = (v) => (v === null || v === false ? '(none)' : v === '' ? '""' : typeof v === 'string' ? v : JSON.stringify(v));
const lineOf = (r) => (typeof r.to === 'boolean' && r.part !== 'rules' ? `  ${r.part}  add ${r.name}` : `  ${r.part}  ${r.name}: ${word(r.from)} -> ${word(r.to)}`);

function setupText(d) {
  const lines = d.steps.filter((s) => s.change).map(lineOf);
  const late = d.steps.filter((s) => s.waits).map((s) => `NOT PROTECTED YET: the ${s.name} is not in the store. Read it in on a line of your own, then run this command again.`);
  if (!lines.length) return ['Nothing to change now.', ...late].join('\n');
  if (d.applied) return [`Set up. ${d.changes} changes were made:`, ...lines, ...late].join('\n');
  return [`The file would make ${d.changes} changes. Nothing was changed yet:`, ...lines, ...late, 'To make them, run the same command with --yes.'].join('\n');
}

export const ROWS = [
  {
    name: 'company setup',
    group: 'company',
    summary: 'Fit this store to your company from one file: rules, login, teams, AI models, restricted folders. It shows the changes first, and makes them only with --yes. What the file does not name stays as it is.',
    who: WHO.owner,
    store: 'write',
    key: true,
    args: [arg('file', 'the setup file (JSON); "orchard company show" prints one to start from')],
    options: [opt('yes', 'flag', 'make the changes'), opt('reason', 'text', 'why (default: company setup)')],
    run(input, env) {
      if (env.signer.keyId !== registerOf(env.store).owner) fail('NOT_ALLOWED', 'the setup of the company is made by the owner');
      const want = readSetup(path.resolve(env.cwd || '.', input.file));
      const outside = want.models.find((m) => m.kind === 'outside');
      if (outside && env.store.genesis.cls !== 'code') fail('STAYS_INSIDE', `the model "${outside.name}" runs outside the company; it is named only in a code store, and this is a store of class "${env.store.genesis.cls}"`);
      const steps = planOf(env.store, want);
      const todo = steps.filter((s) => s.change);
      const applied = Boolean(input.yes);
      if (applied && todo.length) {
        const why = textId(env, input.reason || 'company setup', 'the reason', { min: 3 });
        const isTodo = (part, name) => todo.some((s) => s.part === part && s.name === name);
        for (const t of want.teams) if (isTodo('teams', t)) env.act('team-add', { team: t, why });
        for (const r of want.restricted) if (isTodo('restricted', `${r.kind} ${r.path}`)) env.act('restricted-add', { kind: r.kind, id: r.path, why });
        for (const m of want.models) if (isTodo('models', m.name)) env.act('model-set', { name: m.name, kind: m.kind, address: m.address, why });
        const changes = Object.fromEntries(Object.entries(want.rules).filter(([k]) => isTodo('rules', k)));
        if (Object.keys(changes).length) setRules(env.store, makeRules(env.store, [env.signer], changes, env.now), env.now);
      }
      return { applied, changes: todo.length, steps };
    },
    text: setupText,
  },
  {
    name: 'company show',
    group: 'company',
    summary: 'Print the setup of this store in the form of the setup file: to read it, to keep it, or to set up a further store the same way.',
    who: 'the owner, an admin or the auditor',
    store: 'read',
    key: true,
    args: [],
    options: [],
    run(input, env) {
      const register = registerOf(env.store);
      const me = register.live(env.signer.keyId);
      if (me.kind !== 'person' || !me.roles.some((r) => ['owner', 'admin', 'auditor'].includes(r))) fail('NOT_ALLOWED', 'the setup is shown to the owner, the admins and the auditor');
      const now = rulesOf(env.store);
      const base = defaults();
      const logins = Object.values(LOGIN);
      return {
        company: 1,
        rules: Object.fromEntries(Object.keys(base).sort().filter((k) => k !== CLASS_RULE && !logins.includes(k) && !same(now[k], base[k])).map((k) => [k, now[k]])),
        login: Object.fromEntries(Object.entries(LOGIN).map(([k, name]) => [k, now[name]])),
        teams: teams(env.store).map((t) => t.team).sort(),
        models: models(env.store).map((m) => ({ name: m.name, kind: m.kind, address: m.address })),
        restricted: marksOf(env.store).filter((m) => m.kind !== 'item').map((m) => ({ kind: m.kind, path: m.path })).sort((a, b) => (`${a.kind} ${a.path}` < `${b.kind} ${b.path}` ? -1 : 1)),
      };
    },
    text: (d) => JSON.stringify(d, null, 2),
  },
];
