#!/usr/bin/env node
// C.9.6 §6.4: Design System 2.0 adoption, measured the same way before and after.
//   node scripts/ds-adoption.mjs [baseRef]      (default base 53e50c9, the C.9.6 starting commit)
// For each priority screen file it counts recurring interface-pattern instances:
//   DS instances     — JSX elements imported from @tropos/ui-web (web) or ./ds / ../components/ds (Driver native)
//   legacy instances — hand-built equivalents: <button|table|input|select|textarea style=…>, and elements whose inline
//                      style hard-codes a hex colour for background/border (cards, pills, panels)
// Adoption = DS / (DS + legacy). It is a heuristic over source, not a visual audit: it counts real usages only (no
// unused imports or wrappers), and token-bound inline styles (var(--tp-…)) are not counted as legacy.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const base = process.argv[2] ?? '53e50c9';
export const PRIORITY = [
  ['Energy', 'Portfolio (template + workspace)', ['apps/energy/src/Template.tsx', 'apps/energy/src/PortfolioWorkspace.tsx']],
  ['Energy', 'Setup & commissioning', ['apps/energy/src/Commissioning.tsx', 'apps/energy/src/SetupSummary.tsx']],
  ['Energy', 'Extras (documents, warranty, data)', ['apps/energy/src/EnergyExtras.tsx']],
  ['Energy', 'Inspections', ['apps/energy/src/Inspections.tsx']],
  ['Energy', 'Reporting', ['apps/energy/src/Reporting.tsx']],
  ['Operations', 'Platform console panels', ['apps/operations/src/PlatformConsole.tsx']],
  ['Operations', 'Storage reconciliation', ['apps/operations/src/StorageReconciliation.tsx']],
  ['Operations', 'Fleet plan detail', ['apps/operations/src/FleetPlanDetail.tsx']],
  ['Operations', 'Schedule', ['apps/operations/src/views/Schedule.tsx']],
  ['Operations', 'Workflows', ['apps/operations/src/Workflows.tsx']],
  ['Driver', 'Home charging', ['apps/driver/src/components/HomeChargingLog.tsx']],
  ['Driver', 'Analytics', ['apps/driver/src/screens/AnalyticsScreen.tsx']],
  ['Transition', 'Application', ['apps/transition/src/TransitionApp.tsx']],
];

const read = (ref, f) => {
  if (ref === 'HEAD~WORKTREE') return existsSync(f) ? readFileSync(f, 'utf8') : null;
  try { return execSync(`git show ${ref}:${f}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32e6 }); } catch { return null; }
};
export function count(src) {
  if (!src) return { ds: 0, legacy: 0 };
  const names = new Set();
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"](@tropos\/ui-web|\.\/ds|\.\.\/components\/ds|\.\/components\/ds)['"]/g))
    for (const n of m[1].split(',')) { const k = n.trim().split(/\s+as\s+/).pop(); if (k && /^[A-Z]/.test(k) && !k.startsWith('type ')) names.add(k); }
  let ds = 0;
  for (const n of names) ds += (src.match(new RegExp(`<${n}[\\s/>]`, 'g')) ?? []).length;
  const legacyControls = (src.match(/<(button|table|input|select|textarea)\b[^>]*style=\{\{/g) ?? []).length;
  const hexStyled = (src.match(/style=\{\{[^}]*(background|border)[^}]*#[0-9A-Fa-f]{3,6}/g) ?? []).length;
  return { ds, legacy: legacyControls + hexStyled };
}
const pct = (c) => (c.ds + c.legacy ? Math.round((100 * c.ds) / (c.ds + c.legacy)) : null);
const rows = [];
let tb = { ds: 0, legacy: 0 }, ta = { ds: 0, legacy: 0 };
for (const [product, screen, files] of PRIORITY) {
  const b = files.map((f) => count(read(base, f))).reduce((x, y) => ({ ds: x.ds + y.ds, legacy: x.legacy + y.legacy }));
  const a = files.map((f) => count(read('HEAD~WORKTREE', f))).reduce((x, y) => ({ ds: x.ds + y.ds, legacy: x.legacy + y.legacy }));
  tb = { ds: tb.ds + b.ds, legacy: tb.legacy + b.legacy }; ta = { ds: ta.ds + a.ds, legacy: ta.legacy + a.legacy };
  rows.push({ product, screen, before: { ...b, pct: pct(b) }, after: { ...a, pct: pct(a) } });
}
const fmt = (c) => `${c.pct ?? '—'} % (${c.ds} DS / ${c.legacy} legacy)`;
console.log(`| Product | Screen | ${base} | working tree |\n|---|---|---|---|`);
for (const r of rows) console.log(`| ${r.product} | ${r.screen} | ${fmt(r.before)} | ${fmt(r.after)} |`);
console.log(`| **All priority screens** | | **${fmt({ ...tb, pct: pct(tb) })}** | **${fmt({ ...ta, pct: pct(ta) })}** |`);
