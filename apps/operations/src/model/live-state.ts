// Phase 6.3 §8: what Operations may show for a role, and which API answer may be applied.
//
// Data honesty (ADR-0008): in live mode the design samples are NEVER a fallback. Before Tropos Core has answered for
// a role, or when it cannot be reached, the screen says so and shows no figures. The samples remain available only
// in explicit demo mode (?mode=demo), where every screen is labelled "design sample data".

export type LiveStatus = 'loading' | 'live' | 'offline' | undefined;
export type LiveScreen = 'demo-samples' | 'live' | 'connecting' | 'unavailable';

/** Decide the screen for a role. `hasLive` = Tropos Core data for the role AND the organisation now selected. */
export function liveScreen(mode: 'live' | 'demo', hasLive: boolean, status: LiveStatus): LiveScreen {
  if (mode === 'demo') return 'demo-samples';
  if (hasLive) return 'live';
  return status === 'offline' ? 'unavailable' : 'connecting';
}

/**
 * Latest-request-wins guard, per key (role). Each load takes a ticket; an answer is applied only if no newer load for
 * the same key has started since. This stops a slow answer for organisation A overwriting organisation B after a
 * quick switch A → B (and a late failure for A marking B unavailable).
 */
export class LatestOnly {
  private seq = new Map<string, number>();
  /** Start a load for `key`; returns a function that says whether this load is still the latest. */
  start(key: string): () => boolean {
    const n = (this.seq.get(key) ?? 0) + 1;
    this.seq.set(key, n);
    return () => this.seq.get(key) === n;
  }
}
