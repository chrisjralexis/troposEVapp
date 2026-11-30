// Read-only vendor connectors (live data paths). Each connector only READS: there is no write or
// command method in this interface by design. Normalisation reuses the vendor adapters in vendors.ts,
// so simulated and live payloads go through exactly the same code.
//
// First connector: SolarEdge Monitoring API (site energy, 15-min). Implemented to SolarEdge's public
// API documentation; NOT yet verified against a live account — status stays "awaiting credentials"
// until REAP confirms the manufacturer and authorises a key (see docs/22-vendor-integrations.md).
import { adapter, type NormalisedInterval } from './vendors';

export type ConnectorErrorKind = 'auth' | 'rate_limited' | 'unavailable' | 'bad_payload' | 'not_found';
export class ConnectorError extends Error {
  constructor(public kind: ConnectorErrorKind, message: string) { super(message); }
}

export interface ReadOnlyConnector {
  key: string;
  vendor: string;
  /** Vendor quota per credential per day (we stay below it). */
  dailyQuota: number;
  /** Longest window one request may cover at 15-min resolution. */
  maxWindowDays: number;
  verification: 'implemented_to_public_docs' | 'verified_live';
  fetchWindow(input: { sourceRef: string; from: Date; to: Date; credential: string; tzOffsetH: number; baseUrl: string }, fetchImpl: typeof fetch): Promise<unknown>;
  normalise(payload: unknown, tzOffsetH: number): NormalisedInterval[];
}

const localDate = (d: Date, tz: number) => new Date(d.getTime() + tz * 3_600_000).toISOString().slice(0, 10);

/** Map an HTTP failure to a kind, never echoing the URL (it carries the API key for SolarEdge). */
function failure(status: number, vendor: string): ConnectorError {
  if (status === 401 || status === 403) return new ConnectorError('auth', `${vendor}: credential rejected (${status})`);
  if (status === 429) return new ConnectorError('rate_limited', `${vendor}: rate limited (429)`);
  if (status === 404) return new ConnectorError('not_found', `${vendor}: source not found (404)`);
  return new ConnectorError('unavailable', `${vendor}: HTTP ${status}`);
}

export const solarEdge: ReadOnlyConnector = {
  key: 'solaredge.monitoring',
  vendor: 'SolarEdge',
  dailyQuota: 250, // documented limit is 300/day per account and per site; keep headroom
  maxWindowDays: 28, // quarter-hour energy is limited to about one month per request
  verification: 'implemented_to_public_docs',
  async fetchWindow({ sourceRef, from, to, credential, tzOffsetH, baseUrl }, fetchImpl) {
    if (!/^\d{1,12}$/.test(sourceRef)) throw new ConnectorError('bad_payload', 'SolarEdge: site id must be numeric');
    const u = new URL(`/site/${sourceRef}/energy`, baseUrl);
    u.searchParams.set('timeUnit', 'QUARTER_OF_AN_HOUR');
    u.searchParams.set('startDate', localDate(from, tzOffsetH));
    u.searchParams.set('endDate', localDate(to, tzOffsetH));
    u.searchParams.set('api_key', credential);
    let r: Response;
    try { r = await fetchImpl(u, { method: 'GET', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) }); }
    catch { throw new ConnectorError('unavailable', 'SolarEdge: network error or timeout'); }
    if (!r.ok) throw failure(r.status, 'SolarEdge');
    try { return await r.json(); } catch { throw new ConnectorError('bad_payload', 'SolarEdge: response is not JSON'); }
  },
  normalise(payload, tzOffsetH) {
    try { return adapter('solaredge.monitoring')!.normalise(payload, { tzOffsetH }); }
    catch (e) { throw new ConnectorError('bad_payload', (e as Error).message); }
  },
};

export const CONNECTORS: readonly ReadOnlyConnector[] = [solarEdge];
export const connector = (key: string) => CONNECTORS.find((c) => c.key === key);
