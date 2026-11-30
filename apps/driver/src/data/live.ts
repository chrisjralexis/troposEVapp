// Live mode: connect the Driver to the Tropos Core API.
//
// Enabled only when EXPO_PUBLIC_TROPOS_API_URL is set at build/start time.
// Otherwise the app runs in DEMO mode on bundled fixtures exactly as the
// Claude Design prototype does. In live mode the API is still a SANDBOX
// (simulated chargers and payments) until real integrations are authorised.

import { createTroposClient, TroposApiError, type SessionView } from '@tropos/api-client';
import { fromMinor, isCompatible, type SiteDto } from '@tropos/shared';
import type { Connector, Site } from './sites';

import { API_URL, IS_LIVE } from './config';
export { API_URL, IS_LIVE };

// Tokens live in the session holder (secure storage on device; see auth.ts, which registers itself
// here so this module stays free of React Native imports and unit-testable).
const tokens: { access: () => Promise<string | null>; refresh: () => Promise<boolean> } = { access: async () => null, refresh: async () => false };
export function setTokenProvider(p: typeof tokens) { tokens.access = p.access; tokens.refresh = p.refresh; }
export const api = createTroposClient({ baseUrl: API_URL ?? 'http://invalid.local', getToken: () => tokens.access(), onUnauthorized: () => tokens.refresh(), timeoutMs: 8_000 });

const PHOTO = (name: string) => name.split('·').pop()!.trim().toUpperCase();

/** Map an API site to the Driver's registry shape. Unknown status is never shown as available. */
export function siteFromDto(d: SiteDto): Site {
  const connectors: Connector[] = d.chargers.flatMap((c) => c.connectors.map((k) => ({
    type: k.standard,
    kw: k.powerKw,
    mode: k.mode,
    state: d.lifecycle === 'planned' ? 'planned' : k.status,
    note: k.note ?? (k.freshness === 'stale' ? 'Charger has not reported recently. Status unknown.' : undefined),
  })));
  return {
    id: d.id, network: d.network as Site['network'], name: d.name, address: d.address, parish: d.parish, lat: d.lat, lng: d.lng,
    access: d.access, status: d.lifecycle === 'live' ? 'live' : 'planned', hours: d.hours,
    price: d.priceDisplay ? fromMinor(d.priceDisplay) : null, idle: d.idleFeeDisplay ? fromMinor(d.idleFeeDisplay) : 0,
    photo: PHOTO(d.name), why: d.why ?? undefined, accessNote: d.accessNote ?? undefined, amenities: d.amenities, connectors,
  };
}

export async function fetchSites(): Promise<Site[]> {
  const r = await api.sites();
  return r.data.map(siteFromDto);
}

/** Pick the first available connector the vehicle can use (1-based, as OCPP numbers them). */
export function pickConnector(site: Site, inlet: string): number | null {
  const i = site.connectors.findIndex((c) => c.state === 'available' && isCompatible(inlet, c.type));
  return i < 0 ? null : i + 1;
}

export type LiveSession = SessionView;
export { TroposApiError };

export function describeError(e: unknown): string {
  if (e instanceof TroposApiError) {
    if (e.code === 'network' || e.code === 'timeout') return 'Tropos is unreachable. Check your connection and try again.';
    return e.correlationId ? `${e.message} (ref ${e.correlationId.slice(0, 8)})` : e.message;
  }
  return 'Something went wrong.';
}
