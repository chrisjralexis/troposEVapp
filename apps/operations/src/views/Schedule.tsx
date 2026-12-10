// View: Schedule
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment, useState } from 'react';
import { FleetPlanDetail } from '../FleetPlanDetail';
import type { V } from '../types';

export function Schedule({ v }: { v: V }) {
  const [openPlan, setOpenPlan] = useState<string | null>(null);
  return (
    <>
      <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
        <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "14px", "flexWrap": "wrap" }}>
          <div>
            <div style={{ "font": "600 15px Archivo,sans-serif" }}>
              {v.schedTitle ?? 'Overnight plan · Grand Anse depot'}
            </div>
            <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
              {v.schedSub ?? '6 chargers · 18:00 to 06:00 · advisory: shows which vehicles can reach their required charge before departure'}
            </div>
          </div>
          <div style={{ "display": "flex", "gap": "8px", "alignItems": "center" }}>
            <button onClick={v.toggleOptimise} style={{ "height": "34px", "padding": "0 13px", "border": `1px solid ${v.optBorder}`, "background": `${v.optBg}`, "color": `${v.optFg}`, "borderRadius": "9px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
              {v.optLabel}
            </button>
            <button onClick={v.toggleManual} aria-pressed={v.manualPressed} style={{ "height": "34px", "padding": "0 13px", "border": `1px solid ${v.manBorder}`, "background": `${v.manBg}`, "color": `${v.manFg}`, "borderRadius": "9px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
              {v.manLabel}
            </button>
          </div>
        </div>
        {v.manual ? (
          <>
            <div style={{ "marginTop": "14px", "padding": "13px 15px", "background": "#FDF6E7", "border": "1px solid #E8D9B0", "borderRadius": "10px", "display": "flex", "alignItems": "flex-start", "gap": "10px" }}>
              <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": "#B4700A", "marginTop": "5px", "flex": "none" }}></span>
              <div style={{ "font": "400 13px/1.5 Archivo,sans-serif", "color": "#7A4E06", "textWrap": "pretty" }}>
                <strong>
                  Manual planning is on.
                </strong>
                {" The automatic proposal is paused for Grand Anse and is not recalculated until you hand back. Nothing is sent to any charger; your change is in the audit log. Editing bars by dragging is not in this build."}
              </div>
            </div>
          </>
        ) : null}
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "marginTop": "18px", "overflowX": "auto" }}>
          <div style={{ "minWidth": "760px" }}>
            <div style={{ "display": "flex", "gap": "0", "paddingLeft": "150px", "borderBottom": "1px solid #EFEDE8", "paddingBottom": "7px" }}>
              {(v.hours ?? []).map((h: any, h$i: number) => (
                <Fragment key={h$i}>
                  <div style={{ "flex": "1", "font": "500 10px 'JetBrains Mono',monospace", "color": "#5F6270", "textAlign": "left" }}>
                    {h}
                  </div>
                </Fragment>
              ))}
            </div>
            {(v.schedule ?? []).map((r: any, r$i: number) => (
              <Fragment key={r$i}>
                <div style={{ "display": "flex", "alignItems": "center", "height": "44px", "borderBottom": "1px solid #F6F5F2" }}>
                  <div style={{ "width": "150px", "flex": "none", "paddingRight": "12px" }}>
                    <div style={{ "font": "600 12.5px Archivo,sans-serif", "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis" }}>
                      {r.vehicle}
                    </div>
                    <div style={{ "marginTop": "2px", "font": "500 10px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                      {r.charger}
                    </div>
                  </div>
                  <div style={{ "flex": "1", "position": "relative", "height": "26px", "background": "#F6F5F2", "borderRadius": "5px" }}>
                    {/* C.9.5: a short window keeps its label readable beside the bar instead of clipping it. */}
                    {parseFloat(String(r.width)) < 12 ? (<>
                      <div title={r.label} style={{ "position": "absolute", "top": "0", "bottom": "0", "left": `${r.left}`, "width": `${r.width}`, "minWidth": "6px", "background": `${r.color}`, "borderRadius": "5px" }}></div>
                      <span style={{ "position": "absolute", "top": "50%", "transform": "translateY(-50%)", "left": `calc(${r.left} + ${r.width} + 8px)`, "font": "600 10px 'JetBrains Mono',monospace", "color": "#14151A", "whiteSpace": "nowrap" }}>{r.label}</span>
                    </>) : (
                    <div style={{ "position": "absolute", "top": "0", "bottom": "0", "left": `${r.left}`, "width": `${r.width}`, "background": `${r.color}`, "borderRadius": "5px", "display": "flex", "alignItems": "center", "padding": "0 8px", "overflow": "hidden" }}>
                      <span style={{ "font": "600 10px 'JetBrains Mono',monospace", "color": `${r.textColor}`, "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis" }}>
                        {r.label}
                      </span>
                    </div>)}
                    <div style={{ "position": "absolute", "top": "-5px", "bottom": "-5px", "left": `${r.deadline}`, "width": "2px", "background": "#C13B2E" }}></div>
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "marginTop": "14px", "display": "flex", "gap": "16px", "flexWrap": "wrap", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
          <span style={{ "display": "flex", "alignItems": "center", "gap": "6px" }}>
            <span style={{ "width": "12px", "height": "8px", "borderRadius": "2px", "background": "#2B54D8" }}></span>
            Scheduled charge
          </span>
          <span style={{ "display": "flex", "alignItems": "center", "gap": "6px" }}>
            <span style={{ "width": "12px", "height": "8px", "borderRadius": "2px", "background": "#174C4F" }}></span>
            Priority charge
          </span>
          <span style={{ "display": "flex", "alignItems": "center", "gap": "6px" }}>
            <span style={{ "width": "2px", "height": "12px", "background": "#C13B2E" }}></span>
            Departure deadline
          </span>
        </div>
      </div>
      {v.fleetPlans ? (
        <section aria-label="Saved advisory plans" style={{ "marginTop": "14px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>Saved advisory plans</div>
          <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>{v.fleetPlansNote}</div>
          {v.fleetPlans.length ? v.fleetPlans.map((pl: any) => (
            <div key={pl.id} style={{ "marginTop": "12px", "paddingTop": "12px", "borderTop": "1px solid #EFEDE8", "display": "flex", "alignItems": "center", "gap": "12px", "flexWrap": "wrap" }}>
              <div style={{ "flex": "1 1 260px", "minWidth": "0" }}>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "8px", "flexWrap": "wrap" }}>
                  <span style={{ "font": "600 13.5px Archivo,sans-serif" }}>{pl.title}</span>
                  <span style={{ "font": "500 10.5px 'JetBrains Mono',monospace", "color": "#5F6270" }}>{pl.version}</span>
                  <span style={{ "padding": "2px 7px", "borderRadius": "5px", "background": pl.statusBg, "color": pl.statusFg, "font": "600 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>{pl.status}</span>
                </div>
                <div style={{ "marginTop": "3px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>{pl.meta}</div>
              </div>
              <div style={{ "display": "flex", "gap": "8px" }}>
                {pl.canDecide ? <button onClick={pl.accept} style={{ "height": "36px", "padding": "0 12px", "border": "1px solid #174C4F", "background": "#174C4F", "color": "#fff", "borderRadius": "9px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>Accept</button> : null}
                {pl.canDecide ? <button onClick={pl.reject} style={{ "height": "36px", "padding": "0 12px", "border": "1px solid #D8D5CF", "background": "#fff", "color": "#14151A", "borderRadius": "9px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>Reject</button> : null}
                {v.planRequest ? <button onClick={() => setOpenPlan(pl.id)} aria-expanded={openPlan === pl.id} style={{ "height": "36px", "padding": "0 12px", "border": "1px solid #D8D5CF", "background": "#fff", "color": "#14151A", "borderRadius": "9px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>Open · compare</button> : null}
                {pl.canRevise ? <button onClick={pl.revise} style={{ "height": "36px", "padding": "0 12px", "border": "1px solid #D8D5CF", "background": "#fff", "color": "#14151A", "borderRadius": "9px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>Revise from current schedule</button> : null}
              </div>
            </div>
          )) : <div style={{ "marginTop": "12px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>No plans saved yet. Use “Save as advisory plan” above.</div>}
        </section>
      ) : null}
      {openPlan && v.planRequest ? (
        <div style={{ "marginTop": "14px" }}><FleetPlanDetail planId={openPlan} request={v.planRequest} onClose={() => setOpenPlan(null)} /></div>
      ) : null}
      <div style={{ "marginTop": "14px", "padding": "16px 18px", "background": "#fff", "border": "1px dashed #B9B6AE", "borderRadius": "12px" }}>
        <div style={{ "display": "flex", "alignItems": "center", "gap": "9px" }}>
          <span style={{ "padding": "3px 7px", "borderRadius": "5px", "background": "#E3E52C", "color": "#174C4F", "font": "600 9px 'JetBrains Mono',monospace", "letterSpacing": ".1em" }}>
            FUTURE
          </span>
          <span style={{ "font": "600 14px Archivo,sans-serif" }}>
            Energy-aware optimisation
          </span>
        </div>
        <div style={{ "marginTop": "8px", "font": "400 13px/1.55 Archivo,sans-serif", "color": "#5F6270", "maxWidth": "680px", "textWrap": "pretty" }}>
          The same scheduler will accept solar forecast, site load limit, battery state of charge and time-of-use tariff as constraints. The inputs are stubbed in the interface now so the layout does not change when the solver ships.
        </div>
        <div style={{ "marginTop": "13px", "display": "flex", "gap": "8px", "flexWrap": "wrap" }}>
          <div style={{ "padding": "9px 12px", "background": "#F6F5F2", "border": "1px solid #E4E2DD", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#666A77" }}>
            Solar forecast — off
          </div>
          <div style={{ "padding": "9px 12px", "background": "#F6F5F2", "border": "1px solid #E4E2DD", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#666A77" }}>
            Site load limit — off
          </div>
          <div style={{ "padding": "9px 12px", "background": "#F6F5F2", "border": "1px solid #E4E2DD", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#666A77" }}>
            Tariff windows — off
          </div>
          <div style={{ "padding": "9px 12px", "background": "#F6F5F2", "border": "1px solid #E4E2DD", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#666A77" }}>
            Battery storage — off
          </div>
        </div>
      </div>
    </>
  );
}
