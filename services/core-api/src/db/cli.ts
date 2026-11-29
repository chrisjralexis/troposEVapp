import { loadConfig } from '../config';
import { openDb } from './db';
import { migrate } from './migrate';
import { seed } from './seed';

const cmd = process.argv[2];
const cfg = loadConfig();
if (cfg.TROPOS_ENV === 'production' && cmd !== 'migrate') throw new Error(`refusing to ${cmd} a production database`);
const db = await openDb(cfg);
if (cmd === 'reset') {
  await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}
const applied = await migrate(db);
console.log(applied.length ? `applied: ${applied.join(', ')}` : 'schema up to date');
if (cmd === 'seed' || cmd === 'reset') console.log('seeded', await seed(db));
await db.close();
