import { formatMoney, type Money, type ValueSource } from '@tropos/shared';
import { provenance as provColors } from '@tropos/design-tokens';
export { formatMoney };
export type { Money, ValueSource };

export const kwh = (v: number | null | undefined) => (v == null ? '—' : v >= 10_000 ? `${(v / 1000).toFixed(1)} MWh` : `${Math.round(v).toLocaleString('en-GB')} kWh`);
export const pct = (v: number | null | undefined) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
export const fixed = (v: number | null | undefined, d = 2) => (v == null ? '—' : v.toFixed(d));
export const tonnes = (kg: number) => `${(kg / 1000).toFixed(1)} t`;

export function sourceColors(s: ValueSource | 'unavailable') { return provColors[s]; }
