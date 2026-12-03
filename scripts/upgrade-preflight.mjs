#!/usr/bin/env node
// Read-only pre-upgrade checks. Run against a database BEFORE applying new migrations to it.
//   node scripts/upgrade-preflight.mjs <postgres-url>
// Exit 0: safe to migrate. Exit 1: a check found rows that would make a migration fail (it would roll back
// safely, but the release would stop). Each finding needs a finance or support decision; nothing is changed here.
import pg from 'pg';

const url = process.argv[2];
if (!url) { console.error('usage: upgrade-preflight.mjs <postgres-url>'); process.exit(2); }

// Checks keyed by the migration that adds the constraint. A check is skipped once its migration is applied
// (the constraint then guarantees it) or when the table does not exist yet.
const CHECKS = [
  { migration: '0021_transaction_integrity.sql', table: 'charging_sessions', name: 'one active session per driver',
    sql: `SELECT user_id AS key, count(*)::int AS n FROM charging_sessions WHERE state IN ('requested','authorising','handshake','charging','suspended') GROUP BY 1 HAVING count(*) > 1` },
  { migration: '0021_transaction_integrity.sql', table: 'payments', name: 'one payment per charging session',
    sql: `SELECT session_id AS key, count(*)::int AS n FROM payments WHERE session_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1` },
  { migration: '0021_transaction_integrity.sql', table: 'ledger_entries', name: 'one charge debit per session',
    sql: `SELECT session_id AS key, count(*)::int AS n FROM ledger_entries WHERE kind = 'charge' AND session_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1` },
  { migration: '0021_transaction_integrity.sql', table: 'ledger_entries', name: 'one top-up credit per payment',
    sql: `SELECT payment_id AS key, count(*)::int AS n FROM ledger_entries WHERE kind = 'topup' AND payment_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1` },
];

const c = new pg.Client({ connectionString: url });
await c.connect();
let failed = 0;
try {
  const hasMigrations = (await c.query(`SELECT to_regclass('public.schema_migrations') IS NOT NULL AS ok`)).rows[0].ok;
  const applied = new Set(hasMigrations ? (await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name) : []);
  console.log(`schema: ${applied.size} migrations applied${applied.size ? ` (latest ${[...applied].sort().at(-1)})` : ''}`);
  for (const k of CHECKS) {
    if (applied.has(k.migration)) { console.log(`SKIP  ${k.name}: enforced by ${k.migration}`); continue; }
    const exists = (await c.query('SELECT to_regclass($1) IS NOT NULL AS ok', [`public.${k.table}`])).rows[0].ok;
    if (!exists) { console.log(`SKIP  ${k.name}: table ${k.table} does not exist yet`); continue; }
    const rows = (await c.query(k.sql)).rows;
    if (rows.length) {
      failed++;
      console.log(`FAIL  ${k.name}: ${rows.length} conflicting key(s), e.g. ${rows.slice(0, 5).map((r) => `${r.key}×${r.n}`).join(', ')}`);
    } else console.log(`PASS  ${k.name}`);
  }
} finally { await c.end(); }
console.log(failed ? `preflight: ${failed} check(s) failed. Resolve them (finance or support decision) before migrating.` : 'preflight: safe to migrate');
process.exit(failed ? 1 : 0);
