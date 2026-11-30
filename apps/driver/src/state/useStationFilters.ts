// Station finder state: search, network/availability filters, selection, routing, favourites.
import { useMemo, useState } from 'react';
import { ALL_SITES, siteById, type NetworkId } from '../data/sites';
import type { MapMode, NetFilter, RouteResult } from './AppState';

export function useStationFilters(sitesVersion: number) {
  const [selectedId, setSelectedId] = useState('reap-grand-anse');
  const [query, setQueryState] = useState('');
  const [netFilter, setNetFilterState] = useState<NetFilter>('all');
  const [onlyAvail, setOnlyAvail] = useState(false);
  const [dcOnly, setDcOnly] = useState(false);
  const [publicOnly, setPublicOnly] = useState(false);
  const [mapMode, setMapMode] = useState<MapMode>('map');
  const [routeId, setRouteId] = useState('');
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [favs, setFavs] = useState<Record<string, boolean>>({});

  const filteredSites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_SITES.filter((s) => {
      if (q && !`${s.name} ${s.address} ${s.parish}`.toLowerCase().includes(q)) return false;
      if (netFilter !== 'all' && s.network !== netFilter) return false;
      if (onlyAvail && !(s.status === 'live' && s.state === 'available')) return false;
      if (dcOnly && !s.dc) return false;
      if (publicOnly && s.access !== 'public') return false;
      return true;
    }).sort((a, b) => a.km - b.km);
    // sitesVersion: the registry is replaced in place when live data arrives.
  }, [query, netFilter, onlyAvail, dcOnly, publicOnly, sitesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    state: { selectedId, query, netFilter, onlyAvail, dcOnly, publicOnly, mapMode, routeId, route, favs },
    sites: ALL_SITES,
    filteredSites,
    selectedSite: siteById(selectedId),
    nearestSite: filteredSites[0] ?? ALL_SITES[0],
    actions: {
      selectSite: setSelectedId,
      setQuery: (next: string) => { setQueryState(next); setSelectedId(''); }, // typing clears the selection so the map refits
      setNetFilter: (n: NetFilter) => setNetFilterState((cur) => (cur === n ? 'all' : n)),
      toggleOnlyAvail: () => setOnlyAvail((v) => !v),
      toggleDcOnly: () => setDcOnly((v) => !v),
      togglePublicOnly: () => setPublicOnly((v) => !v),
      clearFilters: () => { setQueryState(''); setNetFilterState('all'); setOnlyAvail(false); setDcOnly(false); setPublicOnly(false); },
      setMapMode,
      setRoute,
      toggleFav: (id: string) => setFavs((f) => ({ ...f, [id]: !f[id] })),
      /** Select a site and open directions to it. */
      directionsTo: (id: string) => { setSelectedId(id); setRouteId(id); setRoute(null); },
    },
  };
}
export type { NetworkId };
