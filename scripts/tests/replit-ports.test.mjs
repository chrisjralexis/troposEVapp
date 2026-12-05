// The Experience Centre's port table (apps/operations/public/start.js) must match the ports .replit exposes,
// and the handbook's Replit table (docs/handbook/04-local-setup.md §4.8). Phase 6.4 found Transition unmapped in start.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const replit = Object.fromEntries([...read('.replit').matchAll(/localPort\s*=\s*(\d+)\s*\nexternalPort\s*=\s*(\d+)/g)].map((m) => [m[1], m[2]]));

test('every app port in the Experience Centre is exposed by .replit, with the same external port', () => {
  const js = read('apps/operations/public/start.js');
  const [, ext, local] = js.match(/replit \? \{([^}]*)\} : \{([^}]*)\}/);
  const parse = (b) => Object.fromEntries([...b.matchAll(/(\w+):\s*(\d+)/g)].map((m) => [m[1], m[2]]));
  const e = parse(ext), l = parse(local);
  assert.deepEqual(Object.keys(e).sort(), Object.keys(l).sort());
  for (const app of Object.keys(l)) assert.equal(e[app], replit[l[app]], `${app}: local ${l[app]} is exposed as ${replit[l[app]]} in .replit, start.js says ${e[app]}`);
  assert.equal(replit['3000'], '80'); // Operations and the Experience Centre
});

test('the handbook Replit table matches .replit', () => {
  const md = read('docs/handbook/04-local-setup.md');
  const rows = Object.fromEntries([...md.matchAll(/^\| (\d{4}) \| (\d+) \|/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(rows, replit);
});
