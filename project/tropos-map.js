// <tropos-map> — Leaflet + OpenStreetMap map of Grenada with Tropos charger pins.
// Loads Leaflet itself (css + js) so it never races the host's mount timing.
(function () {
  const CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  const JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  let loading = null;

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-leaflet]')) {
        const l = document.createElement('link');
        l.rel = 'stylesheet'; l.href = CSS; l.setAttribute('data-leaflet', '');
        l.integrity = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
        l.crossOrigin = 'anonymous';
        document.head.appendChild(l);
      }
      const s = document.createElement('script');
      s.src = JS;
      s.integrity = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH';
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.L);
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return loading;
  }

  const SITES = [
    { id: 'grand-anse', name: 'REAP Charge · Grand Anse', lat: 12.0136, lng: -61.765, state: 'available', label: '60kW · 2' },
    { id: 'port-louis', name: 'Port Louis Marina', lat: 12.049, lng: -61.753, state: 'charging', label: 'IN USE' },
    { id: 'airport', name: 'Maurice Bishop Intl Airport', lat: 11.9955, lng: -61.786, state: 'offline', label: 'OFFLINE' },
    { id: 'true-blue', name: 'True Blue Bay', lat: 12.003, lng: -61.769, state: 'available', label: '22kW · 4' },
    { id: 'grenville', name: 'Grenville Town Centre', lat: 12.1215, lng: -61.625, state: 'available', label: '22kW · 2' },
    { id: 'sauteurs', name: 'Sauteurs', lat: 12.2185, lng: -61.6375, state: 'available', label: '22kW · 2' },
  ];

  const COLORS = {
    available: { bg: '#0E8F6E', fg: '#fff', ring: 'rgba(14,143,110,.34)', border: '#0E8F6E' },
    charging: { bg: '#174C4F', fg: '#E3E52C', ring: 'rgba(23,76,79,.3)', border: '#174C4F' },
    offline: { bg: '#FFFFFF', fg: '#6B6E7A', ring: 'rgba(20,21,26,.12)', border: '#D8D5CF' },
  };

  class TroposMap extends HTMLElement {
    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this.style.display = 'block';
      this.style.position = 'absolute';
      this.style.inset = '0';
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;inset:0;background:#E8E6E1';
      this.appendChild(host);

      loadLeaflet().then((L) => {
        const zoom = Number(this.getAttribute('zoom') || 13);
        const lat = Number(this.getAttribute('lat') || 12.022);
        const lng = Number(this.getAttribute('lng') || -61.767);
        const map = L.map(host, {
          center: [lat, lng], zoom,
          zoomControl: false, attributionControl: true,
        });
        this._map = map;
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap contributors',
          maxZoom: 19,
        }).addTo(map);

        // Restrained, product-grade tile treatment
        const pane = map.getPane('tilePane');
        pane.style.filter = 'saturate(0.35) contrast(0.92) brightness(1.04)';

        SITES.forEach((s) => {
          const c = COLORS[s.state];
          const pulse = s.state === 'charging' ? 'animation:tmpulse 1.6s infinite;' : '';
          const w = 30 + s.label.length * 7.2;
          const icon = L.divIcon({
            className: '',
            html:
              '<div style="display:flex;align-items:center;justify-content:center;gap:6px;width:' + w + 'px;height:24px;box-sizing:border-box;background:' + c.bg +
              ';border:1px solid ' + c.border + ';padding:5px 9px;border-radius:9px;box-shadow:0 5px 14px ' + c.ring +
              ';font:600 11px/1 \'JetBrains Mono\',ui-monospace,monospace;color:' + c.fg + ';white-space:nowrap">' +
              '<span style="width:6px;height:6px;border-radius:3px;background:' + (s.state === 'offline' ? '#9A9DA8' : c.fg) + ';' + pulse + '"></span>' +
              s.label + '</div>',
            iconSize: [w, 24],
            iconAnchor: [w / 2, 30],
          });
          L.marker([s.lat, s.lng], { icon, keyboard: true, title: s.name })
            .addTo(map)
            .on('click', () => { if (window.__troposSelectSite) window.__troposSelectSite(s.id); });
        });

        // driver location
        L.circleMarker([12.0208, -61.758], {
          radius: 7, color: '#fff', weight: 3, fillColor: '#174C4F', fillOpacity: 1,
        }).addTo(map);

        if (!document.getElementById('tmpulse-kf')) {
          const st = document.createElement('style');
          st.id = 'tmpulse-kf';
          st.textContent = '@keyframes tmpulse{0%,100%{opacity:1}50%{opacity:.3}}' +
            '.leaflet-control-attribution{font:400 9px/1.4 system-ui,sans-serif!important;background:rgba(255,255,255,.72)!important}';
          document.head.appendChild(st);
        }
        setTimeout(() => map.invalidateSize(), 60);
      });
    }
    disconnectedCallback() { if (this._map) { this._map.remove(); this._built = false; } }
  }

  if (!customElements.get('tropos-map')) customElements.define('tropos-map', TroposMap);
})();
