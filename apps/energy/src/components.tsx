import { useMemo, useState, type ReactNode } from 'react';
import { sourceColors, type ValueSource } from './format';

/** Every figure carries its provenance: measured, reported, calculated, estimated or unavailable. */
export function Source({ s, label }: { s: ValueSource | 'unavailable'; label?: string }) {
  const c = sourceColors(s);
  return <span className="badge" style={{ background: c.bg, color: c.fg }} title={`Value source: ${s}`}>{label ?? s.toUpperCase()}</span>;
}

export function Tile({ label, value, note, source }: { label: string; value: ReactNode; note?: ReactNode; source?: ValueSource | 'unavailable' }) {
  return (
    <div className="card tile">
      <div className="row" style={{ justifyContent: 'space-between' }}><span className="label">{label}</span>{source && <Source s={source} />}</div>
      <div className="value">{value}</div>
      {note && <div className="note">{note}</div>}
    </div>
  );
}

const GEN = '#00918A'; // validated categorical pair (light surface): teal / amber
const CONS = '#B5650A';

export interface DayPoint { t: string; generationKwh: number; consumptionKwh: number; complete: boolean }

/** Daily generation vs consumption — grouped columns, one kWh axis, hover tooltip, table alternative. */
export function EnergyChart({ data, title }: { data: DayPoint[]; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const W = 760, H = 250, P = { l: 52, r: 8, t: 22, b: 28 };
  const max = useMemo(() => Math.max(1, ...data.flatMap((d) => [d.generationKwh, d.consumptionKwh])), [data]);
  const nice = useMemo(() => { const m = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / m) * m; }, [max]);
  const band = (W - P.l - P.r) / Math.max(1, data.length);
  const bw = Math.min(12, Math.max(3, band / 2 - 2));
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / nice);
  const bar = (x: number, v: number) => {
    const top = y(v), base = y(0), h = Math.max(0, base - top), r = Math.min(4, bw / 2, h);
    return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${base} Z`;
  };
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * nice);
  const h = hover != null ? data[hover] : null;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>{title}</h2>
        <button onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>{asTable ? 'Show chart' : 'Show table'}</button>
      </div>
      <div className="legend" style={{ marginTop: 8 }}><span><i style={{ background: GEN }} />Generation</span><span><i style={{ background: CONS }} />Consumption</span><span className="muted">◌ = incomplete day (gaps or partial period)</span></div>
      {asTable ? (
        <div className="scroll"><table><thead><tr><th>Day (AST)</th><th className="num">Generation</th><th className="num">Consumption</th><th>Data</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.t}><td className="mono">{d.t.slice(0, 10)}</td><td className="num">{d.generationKwh.toFixed(1)} kWh</td><td className="num">{d.consumptionKwh.toFixed(1)} kWh</td><td>{d.complete ? 'complete' : 'gaps'}</td></tr>)}</tbody></table></div>
      ) : (
        <div style={{ position: 'relative' }}>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${title}. ${data.length} days. Use “Show table” for values.`} onMouseLeave={() => setHover(null)}>
            <text x={P.l - 6} y={10} textAnchor="end" fontSize="10" fill="#6B6E7A">kWh</text>
            {ticks.map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#EFEDE8" /><text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#6B6E7A">{t >= 1000 ? `${t / 1000}k` : t}</text></g>)}
                        {data.map((d, i) => {
              const x0 = P.l + i * band + band / 2 - bw - 1;
              return (
                <g key={d.t} onMouseEnter={() => setHover(i)}>
                  <rect x={P.l + i * band} y={P.t} width={band} height={H - P.t - P.b} fill={hover === i ? '#F3F1EC' : 'transparent'} />
                  <path d={bar(x0, d.generationKwh)} fill={GEN} />
                  <path d={bar(x0 + bw + 2, d.consumptionKwh)} fill={CONS} />
                  {!d.complete && <text x={P.l + i * band + band / 2} y={H - P.b + 22} fontSize="10" textAnchor="middle" fill="#B4700A">◌</text>}
                  {(i % Math.ceil(data.length / 8) === 0) && <text x={P.l + i * band + band / 2} y={H - P.b + 12} fontSize="10" textAnchor="middle" fill="#6B6E7A">{d.t.slice(5, 10)}</text>}
                </g>
              );
            })}
            <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} stroke="#D8D5CF" />
          </svg>
          {h && hover != null && (
            <div className="tip" style={{ left: `${((P.l + hover * band + band / 2) / W) * 100}%`, top: `${(y(Math.max(h.generationKwh, h.consumptionKwh)) / H) * 100}%` }}>
              <div className="mono" style={{ opacity: .7 }}>{h.t.slice(0, 10)}{h.complete ? '' : ' · gaps'}</div>
              <div><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: GEN, marginRight: 6 }} />Generation {h.generationKwh.toFixed(1)} kWh</div>
              <div><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: CONS, marginRight: 6 }} />Consumption {h.consumptionKwh.toFixed(1)} kWh</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
