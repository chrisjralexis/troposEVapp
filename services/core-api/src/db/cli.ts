import { loadConfig } from '../config';
import { openDb } from './db';
import { migrate } from './migrate';
import { seed } from './seed';
import { bootstrapAdmin, lockSyntheticAccounts } from './bootstrap';
import { profileOf } from '../config';

const cmd = process.argv[2];
const cfg = loadConfig();
const profile = profileOf(cfg);
if (profile === 'production' && !['migrate', 'bootstrap-admin'].includes(cmd ?? '')) throw new Error(`refusing to ${cmd} a production database`);
if (profile === 'staging' && cmd === 'reset') throw new Error('refusing to reset a staging database (restore from backup instead: scripts/db-restore.sh)');
const db = await openDb(cfg);
if (cmd === 'reset') {
  await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}
const applied = await migrate(db);
console.log(applied.length ? `applied: ${applied.join(', ')}` : 'schema up to date');
if (cmd === 'seed' || cmd === 'reset') {
  console.log('seeded', await seed(db));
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
