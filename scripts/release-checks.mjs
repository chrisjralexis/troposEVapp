#!/usr/bin/env node
// Release gate (C.9.1.2, strengthened in C.9.2.2). Establishes that the EXACT release commit passed the EXPECTED CI
// workflow, run by GitHub Actions in THIS repository, and that every required job of that run's latest attempt
// completed successfully. Check-run names alone are NOT trusted: any app with checks:write, or another workflow, can
// publish a check run called "Browser end-to-end …". Inputs are the GitHub REST responses for the commit:
//   workflow.json  GET /repos/{repo}/actions/workflows/ci.yml                    (the expected workflow: id + path)
//   runs.json      GET /repos/{repo}/actions/runs?head_sha={sha}&per_page=100      (all runs for the commit)
//   jobs.json      GET /repos/{repo}/actions/runs/{run}/attempts/{attempt}/jobs   (jobs of the selected attempt)
// Usage (two steps, because the jobs request depends on the selected run):
//   node scripts/release-checks.mjs select <repo> <sha> workflow.json runs.json        → prints "<run_id> <attempt>"
//   REQUIRED_CHECKS="…" node scripts/release-checks.mjs verify <repo> <sha> workflow.json runs.json jobs.json
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXPECTED_WORKFLOW_PATH = '.github/workflows/ci.yml';
export const requiredFrom = (s) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

/** The newest run of the expected workflow for this commit, from this repository (not a fork). Problems if none. */
export function selectRun({ repo, sha, workflow, runs }) {
  const problems = [];
  if (!workflow || workflow.path !== EXPECTED_WORKFLOW_PATH || !Number.isInteger(workflow.id)) {
    return { run: null, problems: [`expected workflow ${EXPECTED_WORKFLOW_PATH} not found (got ${workflow?.path ?? 'nothing'})`] };
  }
  const list = (runs?.workflow_runs ?? []).filter((r) => r.workflow_id === workflow.id && r.path === EXPECTED_WORKFLOW_PATH
    && r.head_sha === sha && r.repository?.full_name === repo && r.head_repository?.full_name === repo);
  if (!list.length) return { run: null, problems: [`no ${EXPECTED_WORKFLOW_PATH} run in ${repo} for ${sha}`] };
  // Newest run decides (a later failed run is never hidden by an older success); ids increase monotonically.
  const run = [...list].sort((a, b) => b.id - a.id)[0];
  if (run.status !== 'completed') problems.push(`run ${run.id} attempt ${run.run_attempt}: ${run.status} (not finished)`);
  else if (run.conclusion !== 'success') problems.push(`run ${run.id} attempt ${run.run_attempt}: ${run.conclusion}`);
  return { run, problems };
}

/** Every required job exists exactly once in the selected run attempt, for this commit, and concluded success. */
export function verifyJobs({ sha, run, jobs, required }) {
  const problems = [];
  const all = jobs?.jobs ?? [];
  for (const j of all) {
    if (j.run_id !== run.id || j.run_attempt !== run.run_attempt || j.head_sha !== sha)
      problems.push(`job "${j.name}" belongs to run ${j.run_id} attempt ${j.run_attempt} (${j.head_sha}), not the selected run`);
  }
  for (const name of required) {
    const mine = all.filter((j) => j.name === name);
    if (mine.length === 0) problems.push(`${name}: not in run ${run.id} attempt ${run.run_attempt}`);
    else if (mine.length > 1) problems.push(`${name}: ${mine.length} jobs with this name (ambiguous)`);
    else if (mine[0].status !== 'completed') problems.push(`${name}: ${mine[0].status} (not finished)`);
    else if (mine[0].conclusion !== 'success') problems.push(`${name}: ${mine[0].conclusion}`);
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, repo, sha, wf, rn, jb] = process.argv.slice(2);
  const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
  if (!['select', 'verify'].includes(mode) || !repo || !/^[0-9a-f]{40}$/.test(sha ?? '') || !wf || !rn) {
    console.error('usage: release-checks.mjs select|verify <owner/repo> <40-hex sha> workflow.json runs.json [jobs.json]'); process.exit(2);
  }
  const { run, problems } = selectRun({ repo, sha, workflow: read(wf), runs: read(rn) });
  if (mode === 'select') {
    if (!run) { for (const p of problems) console.error(`::error::${p}`); process.exit(1); }
    console.log(`${run.id} ${run.run_attempt}`); process.exit(0);
  }
  const required = requiredFrom(process.env.REQUIRED_CHECKS ?? '');
  if (!required.length) { console.error('REQUIRED_CHECKS is empty: refusing (a gate with nothing to check passes everything)'); process.exit(1); }
  const all = run ? [...problems, ...verifyJobs({ sha, run, jobs: read(jb), required })] : problems;
  if (all.length) { for (const p of all) console.error(`::error::release gate: ${p}`); process.exit(1); }
  console.log(`release gate: ${EXPECTED_WORKFLOW_PATH} run ${run.id} attempt ${run.run_attempt} on ${sha}: all ${required.length} required jobs passed`);
}
