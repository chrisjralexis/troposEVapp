// Staging/production bootstrap helpers (no synthetic shortcuts).
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db';

/** Synthetic fixture accounts (@example.invalid) can never sign in outside the demo profile. */
export async function lockSyntheticAccounts(db: Db, now = new Date()): Promise<number> {
  const r = await db.sys((q) => q.query(`UPDATE users SET disabled_at=coalesce(disabled_at,$1), disabled_reason=coalesce(disabled_reason,'synthetic fixture (not usable outside demo)')
    WHERE email LIKE '%@example.invalid' RETURNING id`, [now.toISOString()]));
  return r.rows.length;
}

/**
 * Create the first platform-administrator invitation. Prints a single-use token that the
 * administrator redeems after signing in with the managed identity provider (MFA required).
 */
export async function bootstrapAdmin(db: Db, email: string, now = new Date()): Promise<{ invitationId: string; token: string; expiresAt: string }> {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('a valid email is required');
  const token = randomBytes(24).toString('base64url');
  const id = `inv_bootstrap_${randomBytes(6).toString('hex')}`;
  const expiresAt = new Date(now.getTime() + 2 * 86_400_000).toISOString();
  await db.sys(async (q) => {
    await q.query(`INSERT INTO tenants (id, slug, name, kind, plan_id, products) VALUES ('ten_platform','tropos','Tropos platform administration','platform','internal','{driver,operations,energy}') ON CONFLICT (id) DO NOTHING`);
    await q.query(`INSERT INTO users (id, email, display_name, disabled_at, disabled_reason) VALUES ('usr_system','system@tropos.invalid','Tropos system',$1,'service identity — cannot sign in') ON CONFLICT (id) DO NOTHING`, [now.toISOString()]);
    await q.query(`INSERT INTO invitations (id,tenant_id,email,role,token_hash,invited_by,expires_at) VALUES ($1,'ten_platform',lower($2),'platform_admin',$3,'usr_system',$4)`,
      [id, email, createHash('sha256').update(token).digest('hex'), expiresAt]);
    await q.query(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES ('ten_platform','usr_system','system','user.invited.bootstrap','auth','invitation',$1,$2,'{}')`, [id, `bootstrap-${id}`]);
  });
  return { invitationId: id, token, expiresAt };
}
