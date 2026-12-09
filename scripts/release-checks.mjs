#!/usr/bin/env node
// C.9.1.2: release gate. Given the check runs of ONE commit (TSV: name, status, conclusion, started_at — from
// `gh api repos/{repo}/commits/{sha}/check-runs`), confirm that every required CI job passed. The most recent run of each
// name decides (a re-run replaces an earlier failure; an earlier success never hides a later failure). Anything other
// than completed + success refuses: cancelled, skipped, neutral, stale, timed_out, action_required, in progress, missing.
//   REQUIRED_CHECKS="name one\nname two" node scripts/release-checks.mjs runs.tsv
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function evaluate(tsv, required) {
  const runs = tsv.split(/\r?\n/).filter(Boolean).map((l) => { const [name, status, conclusion, startedAt] = l.split('\t'); return { name, status, conclusion, startedAt: startedAt ?? '' }; });
  const problems = [];
  for (const name of required) {
    const mine = runs.filter((r) => r.name === name).sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));
    const latest = mine[0];
    if (!latest) problems.push(`${name}: no run for this commit`);
    else if (latest.status !== 'completed') problems.push(`${name}: ${latest.status} (not finished)`);
    else if (latest.conclusion !== 'success') problems.push(`${name}: ${latest.conclusion}`);
  }
  return problems;
}
export const requiredFrom = (s) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const required = requiredFrom(process.env.REQUIRED_CHECKS ?? '');
  if (!required.length) { console.error('REQUIRED_CHECKS is empty: refusing (a gate with nothing to check passes everything)'); process.exit(1); }
  const problems = evaluate(readFileSync(process.argv[2], 'utf8'), required);
  if (problems.length) { for (const p of problems) console.error(`::error::required check not passed: ${p}`); process.exit(1); }
  console.log(`all ${required.length} required checks passed for this commit`);
}
