// View: Tariffs
// Ported from the Claude Design source (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Tariffs({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(300px,1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Tariff builder
          </div>
          <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#6B6E7A" }}>
            Public DC — Grand Anse
          </div>
          <div style={{ "marginTop": "16px", "display": "flex", "flexDirection": "column", "gap": "11px" }}>
            {(v.tariffRows ?? []).map((t: any, t$i: number) => (
              <Fragment key={t$i}>
                <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 14px", "border": "1px solid #EFEDE8", "borderRadius": "10px" }}>
                  <div style={{ "minWidth": "0" }}>
                    <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                      {t.label}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#6B6E7A" }}>
                      {t.note}
                    </div>
                  </div>
                  <div style={{ "font": "600 14px 'JetBrains Mono',monospace", "whiteSpace": "nowrap", "flex": "none" }}>
                    {t.value}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "14px", "padding": "14px", "background": "#F6F5F2", "borderRadius": "10px", "display": "flex", "alignItems": "center", "justifyContent": "space-between" }}>
            <span style={{ "font": "600 13.5px Archivo,sans-serif" }}>
              Typical 30 kWh session
            </span>
            <span style={{ "font": "600 17px 'JetBrains Mono',monospace" }}>
              {v.tariffExample}
            </span>
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Tariff assignment
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "flexDirection": "column", "gap": "9px" }}>
            {(v.tariffAssign ?? []).map((a: any, a$i: number) => (
              <Fragment key={a$i}>
                <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 14px", "border": "1px solid #EFEDE8", "borderRadius": "10px" }}>
                  <div style={{ "minWidth": "0" }}>
                    <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                      {a.scope}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#6B6E7A" }}>
                      {a.detail}
                    </div>
                  </div>
                  <div style={{ "font": "600 12px 'JetBrains Mono',monospace", "color": "#2B54D8", "whiteSpace": "nowrap", "flex": "none" }}>
                    {a.rate}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
