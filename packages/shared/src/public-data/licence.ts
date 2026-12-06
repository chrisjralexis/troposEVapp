// Public-data licensing controls (Phase 6.7).
//
// Publicly accessible is not the same as openly licensed. Every public source has an explicit licence status, and
// every use of its data is checked here before it happens:
//   GREEN  the intended use has been verified as permitted (often with conditions such as attribution);
//   AMBER  the licence, or our commercial use of it, still needs review. Unknown is always AMBER;
//   RED    the intended use is restricted or needs written permission.
// The same rules run in Core (API responses, exports, ingestion) and in scripts/check-public-data.mjs (data files
// committed to the repository), so a source cannot be redistributed by one path while blocked on another.

export type LicenceStatus = 'green' | 'amber' | 'red';
/** What a licence says about one kind of use. `conditional` = permitted with conditions (usually attribution). */
export type LicencePermission = 'permitted' | 'conditional' | 'not_permitted' | 'unknown';

export interface LicenceTerms {
  status: LicenceStatus;
  licenceName: string | null;
  licenceUrl: string | null;
  commercialReuse: LicencePermission;
  redistribution: LicencePermission;
  storageCaching: LicencePermission;
  derivatives: LicencePermission;
  attribution: string | null;
  thirdPartyRestrictions: string | null;
  /** Placing the data in the public source repository. Separate from redistribution to customers: a public
   *  repository is a worldwide republication, so it needs its own review. Undefined = follow redistribution. */
  publicRepository?: LicencePermission;
}

/** The uses Tropos makes of public data, from least to most exposed. */
export type DataUse =
  | 'store'     // keep a copy in Tropos Core (cache or history)
  | 'display'   // show inside a signed-in Tropos application
  | 'api'       // return through a customer-facing API
  | 'export'    // include in a downloadable file or report, values as published
  | 'derive'    // compute new figures from the values (rankings, ratios, aggregates)
  | 'commit';   // keep a data file in the source repository (which is public)

const ok = (p: LicencePermission) => p === 'permitted' || p === 'conditional';

/**
 * Whether `use` is allowed for a source, and why not. A RED or AMBER source never leaves Tropos (no display to
 * customers, API, export or committed file); AMBER data may be stored for internal licence review only.
 * A GREEN source still needs the specific permission for each use: GREEN with redistribution "unknown" cannot be
 * exported. Commercial reuse is required for every customer-facing use because Tropos is a commercial product.
 */
export function allowedUse(t: LicenceTerms, use: DataUse): { allowed: boolean; reason: string } {
  if (t.status === 'red') return { allowed: false, reason: 'licence status RED: use restricted or permission required' };
  if (t.status === 'amber') {
    return use === 'store' && ok(t.storageCaching)
      ? { allowed: true, reason: 'AMBER: stored for internal licence review only' }
      : { allowed: false, reason: 'licence status AMBER: needs review before this use' };
  }
  if (!ok(t.storageCaching)) return { allowed: false, reason: 'storage or caching not permitted' };
  if (use === 'store') return { allowed: true, reason: 'GREEN: storage permitted' };
  if (!ok(t.commercialReuse)) return { allowed: false, reason: 'commercial reuse not confirmed' };
  if (use === 'display') return { allowed: true, reason: 'GREEN: display with attribution' };
  // Derived figures stay inside Tropos screens, but they are new works based on the data.
  if (use === 'derive') return ok(t.derivatives) ? { allowed: true, reason: 'GREEN: derived figures permitted with attribution' } : { allowed: false, reason: 'derivative works not confirmed' };
  if (!ok(t.redistribution)) return { allowed: false, reason: 'redistribution not confirmed' };
  if (use === 'commit' && !ok(t.publicRepository ?? t.redistribution)) return { allowed: false, reason: 'publication in the public repository not cleared' };
  return { allowed: true, reason: `GREEN: ${use} permitted with attribution` };
}

/** Text that must accompany any displayed, exported or redistributed value from this source. */
export const attributionLine = (t: LicenceTerms, publisher: string) =>
  t.attribution ?? `Source: ${publisher}${t.licenceName ? ` (${t.licenceName})` : ''}`;
