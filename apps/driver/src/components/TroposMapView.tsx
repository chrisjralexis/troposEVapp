import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { ALL_SITES, DRIVER, NETWORKS, sitesVersion } from '../data/sites';
import { RouteResult } from '../state/AppState';

// Leaflet map hosted in a WebView — React Native has no native Leaflet, and the
// design's pin/popup treatment is specified in CSS. Swap for the app's licensed
// map SDK in production; keep the desaturated tiles so pins stay dominant.

interface Props {
  ids?: string[];
  selectedId?: string;
  routeId?: string;
  onSelectSite?: (id: string) => void;
  onHoverSite?: (id: string) => void;
  onDirections?: (id: string) => void;
  onRoute?: (id: string, route: RouteResult) => void;
}

function buildHtml() {
  const payload = JSON.stringify(
    ALL_SITES.map((s) => ({
      id: s.id,
      name: s.name,
      address: s.address,
      parish: s.parish,
      lat: s.lat,
      lng: s.lng,
      network: s.network,
      access: s.access,
      status: s.status,
      state: s.state,
      pill: s.pill,
      maxKw: s.maxKw,
      types: s.types,
      price: s.price,
      hours: s.hours,
      avail: s.avail,
      km: s.km,
      total: s.connectors.length,
    })),
  );

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css" />
<style>
  html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#E8E6E1;}
  .leaflet-tile-pane{filter:saturate(0.32) contrast(0.95) brightness(1.05);}
  .leaflet-control-attribution{font:400 9px/1.4 system-ui,sans-serif!important;background:rgba(255,255,255,.72)!important}
  @keyframes tmpulse{0%,100%{opacity:1}50%{opacity:.3}}
  .tpin{display:flex;align-items:center;justify-content:center;gap:6px;height:24px;box-sizing:border-box;
    padding:5px 9px;border-radius:9px;box-shadow:0 5px 14px rgba(20,21,26,.16);
    font:600 11px/1 'JetBrains Mono',ui-monospace,monospace;white-space:nowrap;}
  .tpin.sel{height:30px;font-size:12px;box-shadow:0 8px 20px rgba(20,21,26,.3);}
  .tdot{width:6px;height:6px;border-radius:3px;flex:none;}
  .tcluster{display:flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 10px;
    border-radius:9px;box-shadow:0 5px 14px rgba(20,21,26,.18);
    font:600 12px/1 'JetBrains Mono',ui-monospace,monospace;color:#F6F5F2;}
  .tcluster .n{font-size:12px;}
  .tcluster .s{font:500 8.5px/1 'JetBrains Mono',ui-monospace,monospace;opacity:.75;letter-spacing:.06em;}
  .leaflet-popup-content-wrapper{border-radius:14px;box-shadow:0 10px 34px rgba(20,21,26,.22);}
  .leaflet-popup-content{margin:14px 15px;width:232px!important;font-family:Archivo,system-ui,sans-serif;}
  .pop-h{display:flex;align-items:center;gap:6px;}
  .pop-name{margin-top:7px;font:600 15px/1.25 Archivo,sans-serif;color:#14151A;}
  .pop-sub{margin-top:4px;font:400 12px/1.4 Archivo,sans-serif;color:#8C909E;}
  .pop-rule{margin:11px 0;height:1px;background:#EFEDE8;}
  .pop-row{display:flex;justify-content:space-between;font:500 11.5px Archivo,sans-serif;color:#54576A;}
  .pop-status{margin-top:9px;font:600 11.5px Archivo,sans-serif;}
  .pop-btns{margin-top:12px;display:flex;gap:7px;}
  .pop-btn{flex:1;height:34px;border:0;border-radius:9px;font:600 12.5px Archivo,sans-serif;cursor:pointer;}
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
<script>
  var SITES = ${payload};
  var NETWORKS = ${JSON.stringify(NETWORKS)};
  var DRIVER = ${JSON.stringify(DRIVER)};
  var map, markers = {}, routeLayer = null, mounted = false, cluster = null;

  // 15 of the 22 sites sit within ~6 km of St George's and 16 pairs are under
  // 600 m apart, so at island zoom the label pills collide into an unreadable
  // clump. Collapse them into a count bubble until the zoom can separate them.
  var CLUSTER_OFF_ZOOM = 14;

  function post(type, payload) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: type }, payload)));
  }

  function pinHtml(s, selected) {
    var net = NETWORKS[s.network];
    var fleetOrPlanned = s.access === 'restricted' || s.status === 'planned';
    var bg = net.color, fg = net.ink, border = net.color, dot = net.ink, pulse = '';
    if (s.state === 'busy') { bg = net.deep; pulse = 'animation:tmpulse 1.6s infinite;'; }
    if (fleetOrPlanned) { bg = '#fff'; fg = net.deep; border = net.color; dot = net.color; }
    if (s.state === 'offline') { bg = '#fff'; fg = '#9A2D22'; border = '#E7C2BB'; dot = '#C13B2E'; }
    var dashed = fleetOrPlanned ? 'dashed' : 'solid';
    return '<div class="tpin' + (selected ? ' sel' : '') + '" style="background:' + bg +
      ';border:1px ' + dashed + ' ' + border + ';color:' + fg + '">' +
      '<span class="tdot" style="background:' + dot + ';' + pulse + '"></span>' + s.pill + '</div>';
  }

  function popupHtml(s) {
    var net = NETWORKS[s.network];
    var statusText, statusColor;
    if (s.status === 'planned') { statusText = 'Planned'; statusColor = '#8C909E'; }
    else if (s.state === 'offline') { statusText = 'Offline — not accepting sessions'; statusColor = '#C13B2E'; }
    else if (s.state === 'busy') { statusText = 'All ' + s.total + ' in use'; statusColor = net.deep; }
    else { statusText = s.avail + ' of ' + s.total + ' free'; statusColor = '#0A6E55'; }
    var priceLine = s.price == null ? 'Fleet card' : s.price.toFixed(2) + ' EC$/kWh';
    var accessChip = s.access === 'restricted'
      ? '<span style="padding:2px 6px;border-radius:5px;background:#F2F0EB;font:600 8.5px \\'JetBrains Mono\\',monospace;color:#54576A">FLEET</span>' : '';
    return '<div>' +
      '<div class="pop-h"><span class="tdot" style="background:' + net.color + '"></span>' +
        '<span style="font:600 9px \\'JetBrains Mono\\',monospace;letter-spacing:.1em;color:' + net.deep + '">' + net.name.toUpperCase() + '</span>' +
        accessChip + '</div>' +
      '<div class="pop-name">' + s.name + '</div>' +
      '<div class="pop-sub">' + s.address + ' · ' + s.parish + '<br>' + s.km.toFixed(1) + ' km away</div>' +
      '<div class="pop-rule"></div>' +
      '<div class="pop-row"><span>' + s.maxKw + ' kW · ' + s.types.join(' / ') + '</span><span>' + priceLine + '</span></div>' +
      '<div class="pop-row" style="margin-top:5px"><span>' + s.hours + '</span></div>' +
      '<div class="pop-status" style="color:' + statusColor + '">' + statusText + '</div>' +
      '<div class="pop-btns">' +
        '<button class="pop-btn" style="background:#174C4F;color:#fff" onclick="details(\\'' + s.id + '\\')">Details</button>' +
        '<button class="pop-btn" style="background:#fff;color:#14151A;border:1px solid #D8D5CF" onclick="directions(\\'' + s.id + '\\')">Directions</button>' +
      '</div></div>';
  }

  window.details = function (id) { post('select', { id: id }); };
  window.directions = function (id) { post('directions', { id: id }); };

  // A cluster takes the network colour when every site in it is one network,
  // and the neutral deep teal when it is mixed.
  function clusterIcon(c) {
    var children = c.getAllChildMarkers();
    var nets = {}, n = children.length;
    children.forEach(function (m) { if (m.__net) nets[m.__net] = 1; });
    var keys = Object.keys(nets);
    var bg = keys.length === 1 ? NETWORKS[keys[0]].color : '#0E2E30';
    var w = 46 + String(n).length * 7;
    return L.divIcon({
      className: '',
      html: '<div class="tcluster" style="background:' + bg + '">' +
        '<span class="n">' + n + '</span><span class="s">SITES</span></div>',
      iconSize: [w, 28], iconAnchor: [w / 2, 34],
    });
  }

  function render(ids, selectedId) {
    if (cluster) { map.removeLayer(cluster); }
    markers = {};
    cluster = L.markerClusterGroup({
      maxClusterRadius: 48,
      disableClusteringAtZoom: CLUSTER_OFF_ZOOM,
      spiderfyOnMaxZoom: false,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      iconCreateFunction: clusterIcon,
    });
    var shown = SITES.filter(function (s) { return !ids || !ids.length || ids.indexOf(s.id) >= 0; });
    shown.forEach(function (s) {
      var selected = s.id === selectedId;
      var w = 30 + s.pill.length * 7.4;
      var icon = L.divIcon({
        className: '', html: pinHtml(s, selected),
        iconSize: [w, selected ? 30 : 24], iconAnchor: [w / 2, (selected ? 30 : 24) + 6],
      });
      var m = L.marker([s.lat, s.lng], { icon: icon, title: s.name, zIndexOffset: selected ? 1000 : 0 })
        .bindPopup(popupHtml(s))
        .on('click', function () { post('hover', { id: s.id }); });
      m.__net = s.network;
      markers[s.id] = m;
      cluster.addLayer(m);
    });
    map.addLayer(cluster);
    return shown;
  }

  function fit(shown) {
    var mainland = shown.filter(function (s) { return s.lat < 12.3; });
    var use = mainland.length ? mainland : shown;
    if (!use.length) return;
    map.fitBounds(L.latLngBounds(use.map(function (s) { return [s.lat, s.lng]; })),
      { padding: [100, 180], maxZoom: 12.4 });
  }

  function drawRoute(id) {
    if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
    var s = SITES.filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    var from = DRIVER.lng + ',' + DRIVER.lat, to = s.lng + ',' + s.lat;
    var url = 'https://router.project-osrm.org/route/v1/driving/' + from + ';' + to +
      '?overview=full&geometries=geojson&steps=true';
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; fallback(s); } }, 4000);
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      if (done) return; done = true; clearTimeout(timer);
      var route = j && j.routes && j.routes[0];
      if (!route) return fallback(s);
      var coords = route.geometry.coordinates.map(function (p) { return [p[1], p[0]]; });
      routeLayer = L.layerGroup([
        L.polyline(coords, { color: '#fff', weight: 8 }),
        L.polyline(coords, { color: '#174C4F', weight: 4.5 }),
      ]).addTo(map);
      map.fitBounds(L.latLngBounds(coords), { padding: [60, 200] });
      post('route', { id: id, route: {
        km: route.distance / 1000, mins: Math.round(route.duration / 60),
        source: 'measured', steps: buildSteps(route.legs[0].steps),
      }});
    }).catch(function () { if (!done) { done = true; clearTimeout(timer); fallback(s); } });
  }

  function fallback(s) {
    var pts = [[DRIVER.lat, DRIVER.lng], [s.lat, s.lng]];
    routeLayer = L.polyline(pts, { color: '#174C4F', weight: 4.5, opacity: .75, dashArray: '8 8' }).addTo(map);
    map.fitBounds(L.latLngBounds(pts), { padding: [60, 200] });
    post('route', { id: s.id, route: {
      km: s.km, mins: Math.max(1, Math.round((s.km / 34) * 60)), source: 'estimated', steps: [],
    }});
  }

  // Manoeuvre copy must stay grammatical — never a dangling "Left onto".
  function buildSteps(steps) {
    var out = [];
    steps.forEach(function (st) {
      var road = st.name || '';
      var mod = (st.maneuver.modifier || '').replace(/^\\w/, function (ch) { return ch.toUpperCase(); });
      var t = st.maneuver.type, text;
      if (t === 'depart') text = road ? 'Start out on ' + road : 'Start out';
      else if (t === 'arrive') text = 'Arrive at destination';
      else if (t === 'roundabout' || t === 'rotary') text = road ? 'Take the roundabout onto ' + road : 'Take the roundabout';
      else if (!road) text = mod ? mod + ' at the junction' : 'Continue';
      else if (!mod) text = 'Continue on ' + road;
      else if (mod === 'Straight') text = 'Continue straight onto ' + road;
      else text = mod + ' onto ' + road;
      if (st.distance < 40 && t !== 'depart' && t !== 'arrive') return;
      out.push({ text: text, distance: st.distance >= 1000
        ? (st.distance / 1000).toFixed(1) + ' km' : Math.round(st.distance) + ' m' });
    });
    return out;
  }

  map = L.map('map', { center: [12.09, -61.71], zoom: 11, zoomControl: false, attributionControl: true });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors', maxZoom: 19,
  }).addTo(map);
  L.circleMarker([DRIVER.lat, DRIVER.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#174C4F', fillOpacity: 1 })
    .addTo(map).bindTooltip('You are here');

  window.__apply = function (opts) {
    var shown = render(opts.ids, opts.selectedId);
    if (!mounted) { mounted = true; fit(shown); }
    else if (opts.selectedId && markers[opts.selectedId]) {
      var s = SITES.filter(function (x) { return x.id === opts.selectedId; })[0];
      map.flyTo([s.lat, s.lng], Math.max(map.getZoom(), CLUSTER_OFF_ZOOM), { duration: 0.6 });
      setTimeout(function () {
        var m = markers[opts.selectedId];
        if (!m) return;
        // Past CLUSTER_OFF_ZOOM the marker is uncollapsed, but if the fly was
        // interrupted it may still be inside a cluster — expand it first.
        if (cluster && !map.hasLayer(m)) cluster.zoomToShowLayer(m, function () { m.openPopup(); });
        else m.openPopup();
      }, 640);
    } else if (!opts.selectedId) { fit(shown); }
    if (opts.routeId) drawRoute(opts.routeId);
    else if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
  };

  setTimeout(function () { map.invalidateSize(); }, 60);
</script>
</body>
</html>`;
}

export default function TroposMapView({ ids, selectedId, routeId, onSelectSite, onHoverSite, onDirections, onRoute }: Props) {
  // Rebuilt when live data replaces the bundled registry.
  const v = sitesVersion();
  const html = useMemo(buildHtml, [v]);
  const ref = useRef<WebView>(null);

  const apply = `window.__apply && window.__apply(${JSON.stringify({
    ids: ids ?? [],
    selectedId: selectedId ?? '',
    routeId: routeId ?? '',
  })}); true;`;

  // The app drives the map only through these attributes, so push them on change.
  useEffect(() => {
    ref.current?.injectJavaScript(apply);
  }, [apply]);

  return (
    <WebView
      ref={ref}
      style={styles.webview}
      originWhitelist={['*']}
      source={{ html }}
      javaScriptEnabled
      domStorageEnabled
      injectedJavaScript={apply}
      onLoadEnd={() => ref.current?.injectJavaScript(apply)}
      onMessage={(event) => {
        try {
          const data = JSON.parse(event.nativeEvent.data);
          if (data.type === 'select') onSelectSite?.(data.id);
          else if (data.type === 'hover') onHoverSite?.(data.id);
          else if (data.type === 'directions') onDirections?.(data.id);
          else if (data.type === 'route') onRoute?.(data.id, data.route);
        } catch {
          // ignore malformed messages
        }
      }}
    />
  );
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: '#E8E6E1' },
});
