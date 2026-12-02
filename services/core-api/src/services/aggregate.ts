// Institutional (aggregate) reporting rules, shared by the national, grid and decarbonisation reports.
//  • Territory scope: an analyst sees only the territories of their own organisations; platform staff may
//    choose a territory. Every figure is Tropos network data for that territory, never national statistics.
//  • Small groups: a group with fewer than MIN_AGGREGATE_GROUP sessions is withheld (primary suppression).
//    If exactly one group in a dimension is withheld while the total is published, the smallest other group
//    is withheld too (secondary suppression), so the hidden value cannot be recovered by subtraction.
import { MIN_AGGREGATE_GROUP } from '@tropos/shared';
import type { Principal } from '../auth/principal';
import type { Deps } from '../modules/common';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
export interface TerritoryScope { code: string; name: string; timezone: string; emissionFactorId: string | null }

export async function territoryScope(deps: Deps, p: Principal, requested?: string | null): Promise<TerritoryScope> {
  const own = (await deps.db.sys((q) => q.query<Row>('SELECT DISTINCT territory FROM tenants WHERE id = ANY($1)', [p.memberships.map((m) => m.tenantId)]))).rows.map((r) => String(r.territory));
  const platform = p.memberships.some((m) => m.role === 'platform_admin');
  const code = (requested ?? own[0] ?? 'GD').toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw new ApiError('bad_request', 'territory must be a two-letter code');
  if (!platform && !own.includes(code)) throw new ApiError('forbidden', 'aggregate reports are limited to the territories of your organisation');
  const t = (await deps.db.sys((q) => q.query<Row>('SELECT code, name, timezone, emission_factor_id FROM territories WHERE code=$1', [code]))).rows[0];
  if (!t) throw new ApiError('not_found', 'territory not found');
  return { code, name: String(t.name), timezone: String(t.timezone), emissionFactorId: (t.emission_factor_id as string) ?? null };
}

/** Primary and secondary suppression over the groups of one dimension. `n` = sessions in the group. */
export function suppressGroups<T extends { n: number }>(groups: T[], min = MIN_AGGREGATE_GROUP): (T & { suppressed: boolean })[] {
  const out = groups.map((g) => ({ ...g, suppressed: g.n > 0 && g.n < min }));
  const hidden = out.filter((g) => g.suppressed);
  if (hidden.length === 1) {
    const next = out.filter((g) => !g.suppressed && g.n > 0).sort((a, b) => a.n - b.n)[0];
    if (next) next.suppressed = true;
  }
  return out;
}
