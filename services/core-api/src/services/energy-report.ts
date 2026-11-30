// Client performance report (HTML for print/PDF, and CSV). REAP-branded, with
// provenance, data-quality disclosure and methodology notes on every figure.
import { formatMoney, type EnergySiteSummaryDto } from '@tropos/shared';

export interface ReportInput {
  site: EnergySiteSummaryDto & { commissionedOn: string | null };
  daily: { day: string; generationKwh: number; consumptionKwh: number; complete: boolean }[];
  alarms: { severity: string; message: string; raisedAt: string; clearedAt: string | null }[];
  workOrders: { kind: string; title: string; state: string; dueOn: string | null; findings: string | null }[];
  recommendation: string | null;
  generatedAt: string;
  showMoney: boolean;
}

const esc = (s: unknown) => String(s ?? '—').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const kwh = (v: number | null) => (v == null ? '—' : v >= 10_000 ? `${(v / 1000).toFixed(1)} MWh` : `${Math.round(v).toLocaleString('en-GB')} kWh`);
const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);

function chart(daily: ReportInput['daily']): string {
  const W = 680, H = 180, P = 28;
  const max = Math.max(1, ...daily.flatMap((d) => [d.generationKwh, d.consumptionKwh]));
  const bw = Math.max(2, (W - P) / Math.max(1, daily.length) / 2 - 1);
  const bars = daily.map((d, i) => {
    const x = P + i * ((W - P) / daily.length);
    const g = (d.generationKwh / max) * (H - 20), c = (d.consumptionKwh / max) * (H - 20);
    return `<rect x="${x}" y="${H - g}" width="${bw}" height="${g}" fill="#00918A"/><rect x="${x + bw + 1}" y="${H - c}" width="${bw}" height="${c}" fill="#B5650A"/>${d.complete ? '' : `<text x="${x + bw}" y="${H + 12}" font-size="9" text-anchor="middle" fill="#7A4E06">◌</text>`}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H + 16}" width="100%" role="img" aria-label="Daily generation and consumption"><line x1="${P}" x2="${W}" y1="${H}" y2="${H}" stroke="#D8D5CF"/>${bars}<text x="0" y="12" font-size="9" fill="#6B6E7A">${Math.round(max)} kWh</text></svg>`;
}

export function reportHtml(r: ReportInput): string {
  const s = r.site;
  const incomplete = r.daily.filter((d) => !d.complete).length;
  const rows: [string, string, string, string][] = [
    ['Generation', kwh(s.generationKwh), 'Measured (synthetic)', 'Sum of 15-min interval energy'],
    ['Expected generation', kwh(s.expectedKwh), 'Estimated', 'kWp × reference yield × days with data'],
    ['Specific yield', s.specificYield == null ? '—' : `${s.specificYield.toFixed(1)} kWh/kWp`, 'Calculated', 'Generation ÷ DC capacity'],
    ['Performance ratio', pct(s.performanceRatio), s.performanceRatio == null ? 'Not available' : 'Calculated', s.performanceRatio == null ? 'No plane-of-array irradiance measured on site — not estimated' : 'IEC 61724-1 simplified'],
    ['Self-consumption', pct(s.selfConsumption), 'Calculated', '(generation − export) ÷ generation'],
    ['Self-sufficiency', pct(s.selfSufficiency), 'Calculated', '(consumption − import) ÷ consumption'],
    ['Grid import / export', `${kwh(s.gridImportKwh)} / ${kwh(s.gridExportKwh)}`, 'Measured (synthetic)', 'Site interface meter'],
    ['Avoided CO₂', `${(s.avoidedKgCo2 / 1000).toFixed(2)} t`, 'Estimated', `Generation × ${s.emissionFactorId} (factor under verification)`],
    ['Estimated savings', r.showMoney && s.estimatedSavings ? formatMoney(s.estimatedSavings) : '—', r.showMoney ? 'Estimated' : 'Not shared with your role', 'Self-used kWh × import tariff + export kWh × export credit (placeholder tariffs)'],
    ['Data completeness', pct(s.dataCompleteness), 'Calculated', 'Received ÷ expected 15-min intervals'],
  ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Performance report — ${esc(s.name)}</title>
<style>
@page{size:A4;margin:16mm}body{font-family:Archivo,'Helvetica Neue',Arial,sans-serif;color:#14151A;margin:0;font-size:12px;line-height:1.45}
header{background:#0E2E30;color:#F6F5F2;padding:18px 22px;display:flex;justify-content:space-between;align-items:center}
.brand{font-weight:700;letter-spacing:.06em}.brand i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#E3E52C;margin-right:8px}
.chip{font:500 10px 'JetBrains Mono',monospace;background:#2E2410;color:#D8C79C;border:1px solid #55400F;padding:3px 7px;border-radius:5px}
main{padding:18px 22px}h1{font-size:20px;margin:0 0 2px}h2{font-size:13px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.06em;color:#174C4F}
.sub{color:#54576A;margin:0 0 10px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #EFEDE8;vertical-align:top}
th{font:500 9.5px 'JetBrains Mono',monospace;text-transform:uppercase;color:#6B6E7A}td.n{text-align:right;font-variant-numeric:tabular-nums}
.legend span{margin-right:12px}.legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.note{background:#FDF6E7;border:1px solid #EBD9B4;color:#7A4E06;padding:8px 10px;border-radius:8px;margin-top:8px}
footer{color:#6B6E7A;font-size:10px;padding:10px 22px;border-top:1px solid #EFEDE8}
</style></head><body>
<header><div class="brand"><i></i>REAP · TROPOS ENERGY</div><span class="chip">SYNTHETIC DATA · SANDBOX REPORT</span></header>
<main>
<h1>${esc(s.name)}</h1>
<p class="sub">${esc(s.portfolio)} · ${esc(s.segment)} · ${esc(s.parish)} · ${s.dcKwp.toFixed(1)} kWp DC${r.site.commissionedOn ? ` · commissioned ${esc(r.site.commissionedOn)}` : ''}<br>
Reporting period ${esc(s.period.from.slice(0, 10))} to ${esc(s.period.to.slice(0, 10))} (America/Grenada) · generated ${esc(r.generatedAt.slice(0, 16).replace('T', ' '))} UTC</p>
<h2>Performance indicators</h2>
<table><thead><tr><th>Indicator</th><th style="text-align:right">Value</th><th>Source</th><th>Method</th></tr></thead><tbody>
${rows.map(([a, b, c, d]) => `<tr><td>${esc(a)}</td><td class="n">${esc(b)}</td><td>${esc(c)}</td><td>${esc(d)}</td></tr>`).join('')}
</tbody></table>
<h2>Daily generation and consumption</h2>
<div class="legend"><span><i style="background:#00918A"></i>Generation</span><span><i style="background:#B5650A"></i>Consumption</span><span>◌ incomplete day</span></div>
${chart(r.daily)}
<h2>Plant and equipment</h2>
<table><thead><tr><th>Device</th><th>Make / model</th><th>Integration</th></tr></thead><tbody>
${s.devices.map((d) => `<tr><td>${esc(d.kind.replace('_', ' '))}</td><td>${esc(d.manufacturer)} — ${esc(d.model)}</td><td>${esc(d.integrationStatus)}</td></tr>`).join('')}
</tbody></table>
<h2>Faults and maintenance</h2>
<table><thead><tr><th>Item</th><th>Detail</th><th>Status</th></tr></thead><tbody>
${r.alarms.map((a) => `<tr><td>Alarm · ${esc(a.severity)}</td><td>${esc(a.message)}</td><td>${a.clearedAt ? 'cleared' : 'open'} (${esc(a.raisedAt.slice(0, 10))})</td></tr>`).join('')}
${r.workOrders.map((w) => `<tr><td>Work order · ${esc(w.kind.replace('_', ' '))}</td><td>${esc(w.title)}${w.findings ? `<br><em>Findings:</em> ${esc(w.findings)}` : ''}</td><td>${esc(w.state)}${w.dueOn ? ` · due ${esc(w.dueOn)}` : ''}</td></tr>`).join('') || ''}
${!r.alarms.length && !r.workOrders.length ? '<tr><td colspan="3">No faults or maintenance in this period.</td></tr>' : ''}
</tbody></table>
${r.recommendation ? `<h2>Recommendation</h2><p>${esc(r.recommendation)}</p><p class="sub">Decision support only. Tropos does not control inverters, batteries or chargers.</p>` : ''}
<h2>Data quality and methodology</h2>
<p>${incomplete ? `${incomplete} of ${r.daily.length} days were incomplete (gaps in 15-minute data or a partial period). Totals include only data received; gaps are not filled.` : 'All days in the period were complete.'}
Figures marked <strong>measured</strong> come from interval data; <strong>calculated</strong> figures are derived deterministically (methodology tropos.energy.v1); <strong>estimated</strong> figures rely on models or assumptions.
Performance ratio is only reported where plane-of-array irradiance is measured.</p>
<div class="note">This sandbox report uses synthetic data. It is not a statement of actual plant performance and must not be relied on for financial or warranty decisions.</div>
</main>
<footer>Renewable Energy Asset Performance Ltd. (REAP) · Tropos Energy · methodology tropos.energy.v1 · emission factor ${esc(s.emissionFactorId)}</footer>
</body></html>`;
}

export function reportCsv(r: ReportInput): string {
  const s = r.site;
  const q = (v: unknown) => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t; };
  const lines = [
    ['# Tropos Energy performance report (synthetic sandbox data)'],
    ['site_id', s.id], ['site', s.name], ['period_from', s.period.from], ['period_to', s.period.to], ['dc_kwp', s.dcKwp],
    ['generation_kwh', s.generationKwh.toFixed(3)], ['consumption_kwh', s.consumptionKwh.toFixed(3)], ['grid_import_kwh', s.gridImportKwh.toFixed(3)], ['grid_export_kwh', s.gridExportKwh.toFixed(3)],
    ['performance_ratio', s.performanceRatio == null ? '' : s.performanceRatio.toFixed(4)], ['self_consumption', s.selfConsumption?.toFixed(4) ?? ''], ['self_sufficiency', s.selfSufficiency?.toFixed(4) ?? ''],
    ['data_completeness', s.dataCompleteness.toFixed(4)], ['emission_factor_id', s.emissionFactorId], ['methodology', 'tropos.energy.v1'],
    [],
    ['day_local', 'generation_kwh', 'consumption_kwh', 'complete'],
    ...r.daily.map((d) => [d.day, d.generationKwh.toFixed(3), d.consumptionKwh.toFixed(3), d.complete ? 'yes' : 'no']),
  ];
  return '﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n') + '\r\n';
}
