import { loadConfig } from '../config';
import { openDb } from './db';
import { migrate } from './migrate';
import { seed } from './seed';
import { bootstrapAdmin, lockSyntheticAccounts } from './bootstrap';
import { profileOf } from '../config';

const cmd = process.argv[2];
const cfg = loadConfig();
const profile = profileOf(cfg);
if (profile === 'production' && !['migrate', 'bootstrap-admin', 'verify'].includes(cmd ?? '')) throw new Error(`refusing to ${cmd} a production database`);
if (profile === 'staging' && cmd === 'reset') throw new Error('refusing to reset a staging database (restore from backup instead: scripts/db-restore.sh)');
const db = await openDb(cfg);
if (cmd === 'verify') {
  // Read-only deployment verification (Phase 6 WS2): does NOT migrate or seed. docs/67-deployment-runbook.md
  const { verifyEnvironment, formatChecks } = await import('../ops/verify-env');
  const { createObjectStore } = await import('../storage/objects');
  const { createClamAvScanner, createNoScanner } = await import('../storage/scanner');
  const { createAlertSink, createLogger } = await import('../obs/log');
  const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const r = await verifyEnvironment({ cfg, db, objects: createObjectStore(cfg), scanner: cfg.UPLOAD_SCANNER === 'clamav' ? createClamAvScanner(cfg.CLAMAV_HOST, cfg.CLAMAV_PORT) : createNoScanner(),
    alerts: createAlertSink(cfg, createLogger(cfg.LOG_LEVEL as Parameters<typeof createLogger>[0])) }, { url: arg('--url'), sendTestAlert: process.argv.includes('--send-test-alert') });
  console.log(formatChecks(r.checks));
  console.log(r.ok ? 'verify: all required checks passed' : 'verify: FAILED (see FAIL lines)');
  await db.close();
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'reset') {
  await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}
const applied = await migrate(db);
console.log(applied.length ? `applied: ${applied.join(', ')}` : 'schema up to date');
if (cmd === 'seed' || cmd === 'reset') {
  console.log('seeded', await seed(db, { unconfirmedDemoPayment: true }));
  if (profile !== 'demo') console.log('synthetic accounts locked:', await lockSyntheticAccounts(db));
}
if (cmd === 'bootstrap-admin') {
  const email = process.argv[3];
  if (!email) throw new Error('usage: npm run db:bootstrap-admin -w @tropos/core-api -- <email>');
  const r = await bootstrapAdmin(db, email);
  console.log(`Platform-admin invitation ${r.invitationId} for ${email} (expires ${r.expiresAt}).`);
  console.log(`Single-use token (share securely, never by email in plain text): ${r.token}`);
}
await db.close();
