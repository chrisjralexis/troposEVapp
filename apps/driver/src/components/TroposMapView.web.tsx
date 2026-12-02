// Web build of the map: the same bundled Leaflet page as the native WebView (TroposMapView.tsx), hosted in an
// iframe. react-native-webview has no web implementation, so without this the web Driver showed no map.
import React, { useEffect, useMemo, useRef } from 'react';
import { sitesVersion } from '../data/sites';
import { buildHtml, type Props } from './mapHtml';

export default function TroposMapView({ ids, selectedId, routeId, onSelectSite, onHoverSite, onDirections, onRoute }: Props) {
  const v = sitesVersion();
  const html = useMemo(buildHtml, [v]);
  const ref = useRef<HTMLIFrameElement>(null);
  const opts = useMemo(() => ({ ids: ids ?? [], selectedId: selectedId ?? '', routeId: routeId ?? '' }), [ids, selectedId, routeId]);
  const apply = () => { (ref.current?.contentWindow as unknown as { __apply?: (o: unknown) => void } | null)?.__apply?.(opts); };
  // A block body: the effect must not return __apply's result, which React would treat as a cleanup function.
  useEffect(() => { apply(); }, [opts]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlers = useRef({ onSelectSite, onHoverSite, onDirections, onRoute });
  handlers.current = { onSelectSite, onHoverSite, onDirections, onRoute };
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== 'string') return;
      try {
        const d = JSON.parse(e.data);
        if (!d.tropos) return;
        const h = handlers.current;
        if (d.type === 'select') h.onSelectSite?.(d.id);
        else if (d.type === 'hover') h.onHoverSite?.(d.id);
        else if (d.type === 'directions') h.onDirections?.(d.id);
        else if (d.type === 'route') h.onRoute?.(d.id, d.route);
      } catch { /* ignore */ }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  return <iframe ref={ref} title="Charger map" srcDoc={html} onLoad={apply} style={{ flex: 1, width: '100%', height: '100%', border: 0, background: '#E8E6E1' }} />;
}
