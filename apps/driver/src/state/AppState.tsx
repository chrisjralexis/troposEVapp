import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ALL_SITES, DerivedSite, NetworkId, ROAD_FACTOR, siteById } from '../data/sites';
import { avoidedTransportKg, emissionFactor, fromMinor, money as sharedMoney, splitInclusiveTax, toMinor } from '@tropos/shared';
import { replaceSites, siteById as currentSite } from '../data/sites';
import { api, describeError, fetchSites, IS_LIVE, pickConnector, signInSandbox, TroposApiError, type LiveSession } from '../data/live';

export type Screen =
  | 'welcome'
  | 'signin'
  | 'vehicle'
  | 'home'
  | 'map'
  | 'station'
  | 'scan'
  | 'session'
  | 'complete'
  | 'history'
  | 'account'
  | 'wallet'
  | 'topup'
  | 'notifications'
  | 'rewards'
  | 'garage'
  | 'homecharge'
  | 'issue'
  | 'connect'
  | 'consent'
  | 'ev'
  | 'analytics'
  | 'permissions'
  | 'privacy'
  | 'sessions'
  | 'directions';

export type NetFilter = 'all' | NetworkId;
export type MapMode = 'map' | 'list';

export interface RouteResult {
  km: number;
  mins: number;
  /** `measured` = real road route; `estimated` = crow-flies fallback. */
  source: 'measured' | 'estimated';
  steps: { text: string; distance: string }[];
}

export type Currency = 'XCD' | 'USD';

/**
 * Operational scenarios from the design. In production these are driven by real
 * conditions — connectivity, payment authorisation, charger telemetry, and the
 * freshness of the vehicle-data feed — rather than being selected.
 */
export type Scenario = 'normal' | 'offline' | 'declined' | 'fault' | 'interrupted' | 'stale' | 'lost';

/**
 * Freshness of a connected-vehicle reading. `unavailable` means the value must
 * be withheld rather than shown as a stale number — see MyEvScreen.
 */
export type DataState = 'live' | 'stale' | 'unavailable';

export const TARIFF_XCD = 1.85;
const USD_PER_XCD = 1 / 2.7;
const VAT_RATE = 0.15;

export interface HistorySession {
  id: string;
  site: string;
  date: string;
  vehicle: string;
  kwh: string;
  costXcd: number;
}

export interface Receipt extends HistorySession {}

export type VehicleLink = 'live' | 'stale' | 'lost' | 'manual';

export interface Vehicle {
  name: string;
  plate: string;
  battery: string;
  connector: string;
  /** null when no supported integration supplies it — never a default or last-known value. */
  soc: number | null;
  monthKwh: string;
  monthCostXcd: number;
  sessions: string;
  active: boolean;
  link: VehicleLink;
  linkLabel: string;
}

export interface Scope {
  key: 'battery' | 'info' | 'odo' | 'loc' | 'ctrl';
  name: string;
  tag: 'REQUIRED' | 'OPTIONAL';
  why: string;
  required: boolean;
  on: boolean;
}

export interface AnalyticsTile {
  label: string;
  value: string;
  note: string;
  measured: boolean;
}

export interface EnergyBar {
  label: string;
  height: number;
  current: boolean;
}

export interface SplitRow {
  label: string;
  value: string;
  pct: `${number}%`;
  color: string;
}

export interface ConnectedService {
  name: string;
  shares: string;
  state: string;
  tone: 'success' | 'neutral' | 'brand';
  meta: string;
  action: string;
}

export interface RetentionRow {
  name: string;
  why: string;
  keep: string;
}

export interface DeviceSession {
  name: string;
  tag: string;
  where: string;
  when: string;
  action: string;
  current: boolean;
  unrecognised: boolean;
}

export interface IssueReason {
  label: string;
  selected: boolean;
}

const ISSUE_REASONS = [
  'Charging stopped before I expected',
  'It never started but I was charged',
  'The amount looks wrong',
  'I was charged an idle fee unfairly',
  'The charger is damaged or unsafe',
  'Something else',
];

const SCOPE_DEFS: { key: Scope['key']; name: string; tag: Scope['tag']; why: string }[] = [
  {
    key: 'battery',
    name: 'Battery & charging',
    tag: 'REQUIRED',
    why: 'Battery level, charging status and charge limit. Without it there is nothing to show.',
  },
  {
    key: 'info',
    name: 'Vehicle information',
    tag: 'REQUIRED',
    why: 'Model, battery capacity and connector, so the app filters chargers your car can actually use.',
  },
  {
    key: 'odo',
    name: 'Odometer',
    tag: 'OPTIONAL',
    why: 'Distance travelled, used for efficiency and cost per kilometre. Turn it off and those figures disappear.',
  },
  {
    key: 'loc',
    name: 'Vehicle location',
    tag: 'OPTIONAL',
    why: 'Where the car is. Not needed to find chargers — your phone does that. Off by default.',
  },
  {
    key: 'ctrl',
    name: 'Remote charging controls',
    tag: 'OPTIONAL',
    why: 'Lets Tropos start, stop or set a charge limit on the car. Off by default.',
  },
];

const ENERGY_BY_MONTH: [string, number][] = [
  ['APR', 96],
  ['MAY', 104],
  ['JUN', 118],
  ['JUL', 131],
  ['AUG', 138],
  ['SEP', 142],
];
const ENERGY_BAR_SCALE = 150;
const ENERGY_BAR_MAX_PX = 92;

const SPLIT_ROWS: SplitRow[] = [
  { label: 'Public DC fast', value: '88 kWh', pct: '62%', color: '#174C4F' },
  { label: 'Home charger', value: '46 kWh', pct: '32%', color: '#0E8F6E' },
  { label: 'Workplace AC', value: '8 kWh', pct: '6%', color: '#C9C6BE' },
];

const SERVICES: ConnectedService[] = [
  {
    name: 'Hyundai Bluelink',
    shares:
      'Battery, charging status, vehicle model and odometer flow from Hyundai to Tropos. Location and remote control are not requested.',
    state: 'CONNECTED',
    tone: 'success',
    meta: 'SINCE 04 AUG 2026 · LAST READ 2 MIN AGO',
    action: 'Manage',
  },
  {
    name: 'Smartcar',
    shares:
      'Aggregator used for makes without a direct Tropos integration. Nothing is shared unless you connect a vehicle through it.',
    state: 'NOT USED',
    tone: 'neutral',
    meta: 'NO CONNECTION',
    action: 'Learn more',
  },
  {
    name: 'Payment processor',
    shares:
      'Card details go straight to the processor; Tropos stores a token and the last four digits, never the card number.',
    state: 'REQUIRED',
    tone: 'brand',
    meta: 'PCI DSS · TOKEN ONLY',
    action: 'Details',
  },
  {
    name: 'Map provider',
    shares: 'Map tiles are fetched as you pan. Your searches are not sent with an account identifier.',
    state: 'REQUIRED',
    tone: 'brand',
    meta: 'NO ACCOUNT DATA SENT',
    action: 'Details',
  },
  {
    name: 'REAP Charge — network operator',
    shares:
      'The operator of a charger you use receives the session record it billed: energy, time, tariff and payment state. Not your other sessions, not your vehicle data.',
    state: 'PER SESSION',
    tone: 'brand',
    meta: 'LAST SHARED 12 SEP · TX-90412',
    action: 'Details',
  },
];

const RETENTION: RetentionRow[] = [
  { name: 'Charging receipts', why: 'Accounting and tax records; also your evidence in a dispute.', keep: '7 YEARS' },
  { name: 'Vehicle telemetry', why: 'Battery, charging status and odometer readings.', keep: '90 DAYS' },
  { name: 'Vehicle location', why: 'Permission is off, so none is collected.', keep: 'NOT HELD' },
  { name: 'Support messages', why: 'So a reopened case still has its history.', keep: '24 MONTHS' },
  { name: 'Sign-in and audit records', why: 'Security investigation.', keep: '12 MONTHS' },
];

const DEVICES: DeviceSession[] = [
  {
    name: 'iPhone 14 Pro',
    tag: 'THIS DEVICE',
    where: 'St. George’s, Grenada',
    when: 'active now',
    action: '',
    current: true,
    unrecognised: false,
  },
  {
    name: 'Chrome on macOS',
    tag: '',
    where: 'St. George’s, Grenada',
    when: 'yesterday 17:22',
    action: 'Sign out',
    current: false,
    unrecognised: false,
  },
  {
    name: 'Firefox on Windows',
    tag: 'UNRECOGNISED',
    where: 'Bridgetown, Barbados',
    when: '11 Sep 03:41',
    action: 'Sign out',
    current: false,
    unrecognised: true,
  },
];

const VEHICLE_LINK_LABEL: Record<VehicleLink, string> = {
  live: 'LIVE · HYUNDAI BLUELINK · 2 MIN AGO',
  stale: 'DATA STALE · 3 H 40 M AGO',
  lost: 'CONNECTION LOST · RECONNECT',
  manual: 'ADDED MANUALLY · NO LIVE DATA',
};

const RAW_SESSIONS: [string, string, string, string, string, number][] = [
  ['TX-90412', 'REAP Charge · Grand Anse', '9 Sep · 14:12', 'Kona Electric', '38.4', 71.04],
  ['TX-90366', 'Port Louis Marina', '5 Sep · 09:41', 'Kona Electric', '22.1', 44.2],
  ['TX-90301', 'True Blue Bay', '1 Sep · 18:55', 'Kona Electric', '15.8', 28.44],
  ['TX-90244', 'Maurice Bishop Airport', '27 Aug · 07:20', 'Kona Electric', '41.0', 82.00],
  ['TX-90188', 'Grenville Town Centre', '22 Aug · 16:08', 'Kona Electric', '25.3', 45.54],
];

const SESSIONS: HistorySession[] = RAW_SESSIONS.map(([id, site, date, vehicle, kwh, costXcd]) => ({
  id,
  site,
  date,
  vehicle,
  kwh,
  costXcd,
}));

const TOPUP_AMOUNTS = [50, 100, 200, 500];

function money(xcd: number, currency: Currency) {
  return (currency === 'USD' ? xcd * USD_PER_XCD : xcd).toFixed(2);
}

export interface TopupOption {
  amount: number;
  label: string;
  kwh: number;
  selected: boolean;
}

interface AppContextValue {
  screen: Screen;
  currency: Currency;
  currencyLabel: string;
  charging: boolean;
  receipt: Receipt | null;
  sessions: HistorySession[];
  scenario: Scenario;

  // session telemetry
  soc: number;
  socPct: `${number}%`;
  range: number;
  ringOffset: number;
  power: string;
  kwh: string;
  elapsed: string;
  cost: string;
  etaLabel: string;
  statusLabel: string;
  statusColor: string;
  paused: boolean;
  finalKwh: string;
  finalElapsed: string;
  finalCost: string;
  finalCostXcd: number;
  finalNet: string;
  finalVat: string;
  endMinute: string;

  // tariffs
  priceKwh: string;
  idleFee: string;
  hold: string;
  monthSpend: string;

  // scenario flags
  isOffline: boolean;
  faultActive: boolean;
  declinedOpen: boolean;

  // wallet
  balance: string;
  balanceKwh: number;
  autoTopUp: boolean;
  autoAmount: string;
  autoThreshold: string;
  topupOptions: TopupOption[];
  topupFee: string;
  topupTotal: string;
  topupDone: boolean;

  // notifications
  unreadCount: number;
  unreadLabel: string;
  hasUnread: boolean;

  // referrals
  referralCredit: string;
  referBonus: string;
  copied: boolean;
  copyLabel: string;

  // garage
  vehicles: Vehicle[];

  // home charging
  schedule: boolean;
  solar: boolean;
  homeCost: string;
  homeRate: string;

  // connected vehicle
  dataState: DataState;
  dataStale: boolean;
  dataLost: boolean;
  freshLabel: string;
  sourceLabel: string;
  evSoc: string;
  evSocPct: `${number}%`;
  evRange: string;
  evStatus: string;
  evPlug: string;
  evLimit: string;
  evUpdated: string;
  evOdo: string;
  scopes: Scope[];
  scopeSummary: string;

  // analytics
  analytics: AnalyticsTile[];
  energyBars: EnergyBar[];
  splitRows: SplitRow[];

  // privacy
  services: ConnectedService[];
  retention: RetentionRow[];
  devices: DeviceSession[];

  // report a problem
  issueReasons: IssueReason[];
  issueReasonLabel: string;
  issueSent: boolean;

  // charger network / map
  sites: DerivedSite[];
  filteredSites: DerivedSite[];
  selectedSite: DerivedSite;
  selectedId: string;
  query: string;
  netFilter: NetFilter;
  onlyAvail: boolean;
  dcOnly: boolean;
  publicOnly: boolean;
  mapMode: MapMode;
  routeId: string;
  route: RouteResult | null;
  favs: Record<string, boolean>;
  nearestSite: DerivedSite;

  // nav
  goWelcome: () => void;
  goSignIn: () => void;
  goVehicle: () => void;
  goHome: () => void;
  goMap: () => void;
  goStation: () => void;
  goScan: () => void;
  goSession: () => void;
  goComplete: () => void;
  goHistory: () => void;
  goAccount: () => void;
  goWallet: () => void;
  goTopup: () => void;
  goNotifications: () => void;
  goRewards: () => void;
  goGarage: () => void;
  goHomeCharge: () => void;
  goIssue: () => void;
  goConnect: () => void;
  goConsent: () => void;
  goEv: () => void;
  goAnalytics: () => void;
  goPermissions: () => void;
  goPrivacy: () => void;
  goSessions: () => void;
  goDirections: (id?: string) => void;
  logOut: () => void;
  /** true when connected to the Tropos Core API (sandbox); false = bundled demo data. */
  live: boolean;
  /** Live session phase: authorising → handshake → charging → completed (null in demo mode). */
  phase: string | null;
  liveError: string | null;
  dismissLiveError: () => void;
  /** Session/receipt display strings: prototype copy in demo mode, derived from the session in live mode. */
  sessionSoc: string;
  sessionChargerLine: string;
  sessionWindow: string;
  invoiceLine: string;
  co2Line: string;
  paidLine: string;
  settledLabel: string;

  // actions
  startSession: () => void;
  stopSession: () => void;
  resumeSession: () => void;
  closeDeclined: () => void;
  payFromBalance: () => void;
  toggleCurrency: () => void;
  openReceipt: (s: HistorySession) => void;
  closeReceipt: () => void;
  toggleAutoTopUp: () => void;
  pickTopup: (amount: number) => void;
  confirmTopup: () => void;
  markAllRead: () => void;
  resetUnread: () => void;
  copyCode: () => void;
  selectVehicle: (index: number) => void;
  toggleSchedule: () => void;
  toggleSolar: () => void;
  toggleScope: (key: Scope['key']) => void;
  authoriseVehicle: () => void;
  refreshVehicle: () => void;
  pickIssueReason: (index: number) => void;
  sendIssue: () => void;
  selectSite: (id: string) => void;
  openStation: (id: string) => void;
  setQuery: (q: string) => void;
  setNetFilter: (n: NetFilter) => void;
  toggleOnlyAvail: () => void;
  toggleDcOnly: () => void;
  togglePublicOnly: () => void;
  clearFilters: () => void;
  setMapMode: (m: MapMode) => void;
  setRoute: (r: RouteResult | null) => void;
  toggleFav: (id: string) => void;
  setScenario: (s: Scenario) => void;
  formatMoney: (xcd: number) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [currency, setCurrency] = useState<Currency>('XCD');
  const [charging, setCharging] = useState(false);
  const [t, setT] = useState(0);
  const [soc, setSoc] = useState(34);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const [scenario, setScenarioState] = useState<Scenario>('normal');
  const [declined, setDeclined] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [paidFromBalance, setPaidFromBalance] = useState(false);

  const [balanceXcd, setBalanceXcd] = useState(184.5);
  const [autoTopUp, setAutoTopUp] = useState(true);
  const [topupPick, setTopupPick] = useState(100);
  const [topupDone, setTopupDone] = useState(false);

  const [unread, setUnread] = useState(2);
  const [copied, setCopied] = useState(false);
  const [activeVehicle, setActiveVehicle] = useState(0);
  const [schedule, setSchedule] = useState(true);
  const [solar, setSolar] = useState(false);

  const [perms, setPerms] = useState({ info: true, odo: true, loc: false, ctrl: false });
  const [issueIx, setIssueIx] = useState(0);
  const [issueSent, setIssueSent] = useState(false);

  const [selectedId, setSelectedId] = useState('reap-grand-anse');
  const [query, setQueryState] = useState('');
  const [netFilter, setNetFilterState] = useState<NetFilter>('all');
  const [onlyAvail, setOnlyAvail] = useState(false);
  const [dcOnly, setDcOnly] = useState(false);
  const [publicOnly, setPublicOnly] = useState(false);
  const [mapMode, setMapModeState] = useState<MapMode>('map');
  const [routeId, setRouteId] = useState('');
  const [route, setRouteState] = useState<RouteResult | null>(null);
  const [favs, setFavs] = useState<Record<string, boolean>>({});

  // Live (Core API) mode
  const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [sitesV, setSitesV] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The ticker reads these through refs so a running interval sees current values.
  const scenarioRef = useRef(scenario);
  const resumedRef = useRef(resumed);
  scenarioRef.current = scenario;
  resumedRef.current = resumed;

  const refreshWallet = useCallback(async () => {
    const w = await api.wallet();
    setBalanceXcd(fromMinor(w.balance));
  }, []);

  useEffect(() => {
    if (!IS_LIVE) return;
    let cancelled = false;
    (async () => {
      try {
        await signInSandbox();
        const sites = await fetchSites();
        if (cancelled) return;
        setSitesV(replaceSites(sites));
        await refreshWallet();
      } catch (e) {
        if (!cancelled) setLiveError(`Live data unavailable — showing bundled demo registry. ${describeError(e)}`);
      }
    })();
    return () => { cancelled = true; };
  }, [refreshWallet]);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const clearTick = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const beginSession = useCallback(() => {
    clearTick();
    setScreen('session');
    setCharging(true);
    setT(0);
    setSoc(34);
    setResumed(false);
    intervalRef.current = setInterval(() => {
      setT((prev) => {
        // Interrupted scenario: the vehicle stops accepting power at t >= 5
        // and stays there until the driver retries.
        if (scenarioRef.current === 'interrupted' && !resumedRef.current && prev >= 5) return prev;
        const next = prev + 1;
        setSoc(Math.min(92, 34 + next * 0.9));
        return next;
      });
    }, 900);
  }, [clearTick]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  const startLive = useCallback(async () => {
    const site = currentSite(selectedId);
    const connectorNo = pickConnector(site, 'CCS2'); // active vehicle: Kona Electric (CCS2)
    if (!connectorNo) { setLiveError('No compatible connector is free at this site right now.'); return; }
    try {
      const s = await api.startSession({ siteId: site.id, connectorNo, vehicleId: 'veh_kona' });
      if (s.state === 'failed') { setLiveError(`The charger did not start: ${s.failureReason ?? 'unknown reason'}`); return; }
      setLiveSession(s);
      setScreen('session');
      setCharging(true);
      stopPolling();
      pollRef.current = setInterval(() => {
        api.session(s.id).then(setLiveSession).catch((e) => setLiveError(describeError(e)));
      }, 1500);
    } catch (e) {
      if (e instanceof TroposApiError && /payment_declined/.test(e.message)) { setDeclined(true); return; }
      setLiveError(describeError(e));
    }
  }, [selectedId, stopPolling]);

  const startSession = useCallback(() => {
    if (IS_LIVE) { void startLive(); return; }
    if (scenario === 'declined' && !paidFromBalance) {
      setDeclined(true);
      return;
    }
    beginSession();
  }, [scenario, paidFromBalance, beginSession, startLive]);

  const payFromBalance = useCallback(() => {
    setDeclined(false);
    setPaidFromBalance(true);
    beginSession();
  }, [beginSession]);

  const stopSession = useCallback(() => {
    if (IS_LIVE && liveSession) {
      stopPolling();
      api.stopSession(liveSession.id)
        .then((s) => { setLiveSession(s); setCharging(false); setScreen('complete'); return refreshWallet(); })
        .catch((e) => setLiveError(describeError(e)));
      return;
    }
    clearTick();
    setScreen('complete');
    setCharging(false);
  }, [clearTick, liveSession, stopPolling, refreshWallet]);

  const setScenario = useCallback(
    (next: Scenario) => {
      clearTick();
      setScenarioState(next);
      setDeclined(false);
      setResumed(false);
      setPaidFromBalance(false);
      setCharging(false);
      setT(0);
      setSoc(34);
      // The vehicle-data scenarios are about the car, so they land on My EV.
      setScreen(next === 'stale' || next === 'lost' ? 'ev' : 'home');
    },
    [clearTick],
  );

  const logOut = useCallback(() => {
    clearTick();
    setScreen('welcome');
    setCharging(false);
    setT(0);
    setSoc(34);
    setReceipt(null);
    setDeclined(false);
  }, [clearTick]);

  const copyCode = useCallback(() => {
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
  }, []);

  const go = useCallback((s: Screen) => setScreen(s), []);
  const formatMoney = useCallback((xcd: number) => money(xcd, currency), [currency]);

  const value = useMemo<AppContextValue>(() => {
    const roundedSoc = Math.round(soc);
    const ls = IS_LIVE ? liveSession : null;
    const kwhNum = ls ? ls.energyKwh.value ?? 0 : t * 0.62;
    const secs = ls?.startedAt ? Math.max(0, Math.round(((ls.endedAt ? Date.parse(ls.endedAt) : Date.now()) - Date.parse(ls.startedAt)) / 1000)) : ls ? 0 : t * 26;
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    const paused = scenario === 'interrupted' && charging && t >= 5 && !resumed;
    const finalKwhNum = ls ? kwhNum : t === 0 ? 27.3 : kwhNum;
    // The published tariff is VAT-inclusive, so VAT comes out of the gross.
    // Live mode: the API's priced session (tariff version, integer minor units) is authoritative.
    const finalGrossXcd = ls?.price ? fromMinor(ls.price.gross) : fromMinor(sharedMoney(toMinor(finalKwhNum * TARIFF_XCD)));
    const finalSplit = ls?.price ? { net: ls.price.net, tax: ls.price.tax } : splitInclusiveTax(sharedMoney(toMinor(finalGrossXcd)), VAT_RATE);
    const livePhase = ls?.state ?? null;
    const lsSite = ls ? currentSite(ls.siteId) : null;
    const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');
    const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Grenada' }) : '');
    // Estimated: Kona 6.1 km/kWh vs 8.1 L/100 km petrol, grid factor gd-grid-cm-2014 (to verify).
    const co2Kg = avoidedTransportKg(finalKwhNum, 6.1, 8.1, emissionFactor());
    const phaseLabel = livePhase === 'authorising' ? 'AUTHORISING' : livePhase === 'handshake' ? 'CONNECTING TO VEHICLE' : null;

    const stale = scenario === 'stale';
    const lost = scenario === 'lost';
    const dataState: DataState = lost ? 'unavailable' : stale ? 'stale' : 'live';
    const primaryLink: VehicleLink = lost ? 'lost' : stale ? 'stale' : 'live';

    const vehicles: Vehicle[] = [
      {
        name: 'Kona Electric',
        plate: 'G 4182',
        battery: '64 kWh',
        connector: 'CCS2',
        soc: lost ? null : roundedSoc,
        monthKwh: '142',
        monthCostXcd: 263,
        sessions: '6',
        active: activeVehicle === 0,
        link: primaryLink,
        linkLabel: VEHICLE_LINK_LABEL[primaryLink],
      },
      {
        name: 'Leaf ZE1',
        plate: 'G 7719',
        battery: '40 kWh',
        connector: 'CHAdeMO',
        // Added manually: Tropos has no data source for this car's battery.
        soc: null,
        monthKwh: '48',
        monthCostXcd: 88.8,
        sessions: '2',
        active: activeVehicle === 1,
        link: 'manual',
        linkLabel: VEHICLE_LINK_LABEL.manual,
      },
    ];

    const q = query.trim().toLowerCase();
    const filteredSites = ALL_SITES.filter((s) => {
      if (q && !`${s.name} ${s.address} ${s.parish}`.toLowerCase().includes(q)) return false;
      if (netFilter !== 'all' && s.network !== netFilter) return false;
      if (onlyAvail && !(s.status === 'live' && s.state === 'available')) return false;
      if (dcOnly && !s.dc) return false;
      if (publicOnly && s.access !== 'public') return false;
      return true;
    }).sort((a, b) => a.km - b.km);

    const scopes: Scope[] = SCOPE_DEFS.map((def) => {
      const required = def.key === 'battery' || def.key === 'info';
      return {
        ...def,
        required,
        on: required ? true : !!perms[def.key as keyof typeof perms],
      };
    });

    return {
      screen,
      currency,
      currencyLabel: currency === 'USD' ? 'USD' : 'EC$',
      charging,
      receipt,
      sessions: SESSIONS,
      scenario,

      soc: roundedSoc,
      socPct: `${roundedSoc}%`,
      range: Math.round(roundedSoc * 3.9),
      ringOffset: IS_LIVE && liveSession ? 641 : 641 - (641 * roundedSoc) / 100,
      power: ls ? (ls.powerKw.value == null ? '—' : ls.powerKw.value.toFixed(1)) : t < 2 ? '12.4' : roundedSoc > 80 ? '31.7' : '57.2',
      kwh: kwhNum.toFixed(1),
      elapsed: `${mm}:${ss}`,
      cost: money(kwhNum * TARIFF_XCD, currency),
      etaLabel: ls
        ? 'BATTERY LEVEL NOT REPORTED'
        : paused
        ? 'WAITING FOR VEHICLE'
        : roundedSoc >= 92
          ? 'TARGET REACHED'
          : `FULL IN ~${Math.max(1, Math.round((92 - roundedSoc) / 2.4))} MIN`,
      statusLabel: phaseLabel ?? (paused ? 'PAUSED' : 'CHARGING'),
      statusColor: paused ? '#E8A93B' : '#E3E52C',
      paused,
      finalKwh: finalKwhNum.toFixed(1),
      finalElapsed: ls ? `${mm}:${ss}` : t === 0 ? '19:04' : `${mm}:${ss}`,
      finalCost: money(finalGrossXcd, currency),
      finalCostXcd: finalGrossXcd,
      // Integer minor-unit split so net + VAT always equals the gross shown.
      finalNet: money(fromMinor(finalSplit.net), currency),
      finalVat: money(fromMinor(finalSplit.tax), currency),
      endMinute: t === 0 ? '25' : String(6 + Math.floor(secs / 60)).padStart(2, '0'),

      priceKwh: money(TARIFF_XCD, currency),
      idleFee: money(0.5, currency),
      hold: money(150, currency),
      monthSpend: money(263, currency),

      isOffline: scenario === 'offline',
      faultActive: scenario === 'fault',
      declinedOpen: declined,

      balance: money(balanceXcd, currency),
      balanceKwh: Math.round(balanceXcd / TARIFF_XCD),
      autoTopUp,
      autoAmount: money(200, currency),
      autoThreshold: money(50, currency),
      topupOptions: TOPUP_AMOUNTS.map((amount) => ({
        amount,
        label: money(amount, currency),
        kwh: Math.round(amount / TARIFF_XCD),
        selected: topupPick === amount,
      })),
      topupFee: money(topupPick * 0.025, currency),
      topupTotal: money(topupPick * 1.025, currency),
      topupDone,

      unreadCount: unread,
      unreadLabel: unread > 0 ? `${unread} new` : 'All read',
      hasUnread: unread > 0,

      referralCredit: money(75, currency),
      referBonus: money(25, currency),
      copied,
      copyLabel: copied ? 'Copied' : 'Copy',

      vehicles,

      schedule,
      solar,
      homeCost: money(81.6, currency),
      homeRate: money(0.85, currency),

      dataState,
      dataStale: stale,
      dataLost: lost,
      freshLabel: stale ? 'DATA STALE · 3 H 40 M OLD' : lost ? 'CONNECTION LOST · 11 SEP' : 'LIVE',
      sourceLabel: 'Hyundai Bluelink',
      // When the connection is lost the readings are withheld, never shown as a
      // last-known number. This is a hard requirement of the design.
      evSoc: lost ? '—' : String(roundedSoc),
      evSocPct: lost ? '0%' : `${roundedSoc}%`,
      evRange: lost ? '—' : String(Math.round(roundedSoc * 3.9)),
      evStatus: lost ? 'Unknown' : charging ? 'Charging' : 'Not charging',
      evPlug: lost ? 'No data from the car' : charging ? 'Plugged in · 57.2 kW' : 'Unplugged',
      evLimit: '80',
      evUpdated: stale ? '3 h 40 m ago' : lost ? '11 Sep, 08:14' : '2 minutes ago',
      evOdo: '18 412',
      scopes,
      scopeSummary: `${scopes.filter((s) => s.on).length} of ${scopes.length}`,

      analytics: [
        { label: 'ENERGY', value: '142', note: 'kWh metered at the charger and the home unit', measured: true },
        { label: 'DISTANCE', value: '940', note: 'km from the car odometer', measured: true },
        {
          label: 'EFFICIENCY',
          value: '15.1',
          note: 'kWh / 100 km — energy over distance, includes charging losses',
          measured: false,
        },
        {
          label: 'CHARGING COST',
          value: money(263, currency),
          note: `${currency === 'USD' ? 'USD' : 'EC$'} paid, including VAT`,
          measured: true,
        },
        {
          label: 'COST / KM',
          value: money(0.28, currency),
          note: `${currency === 'USD' ? 'USD' : 'EC$'} — charging cost over odometer distance`,
          measured: false,
        },
        {
          label: 'FUEL NOT BOUGHT',
          value: money(384, currency),
          note: `${currency === 'USD' ? 'USD' : 'EC$'} — petrol at 8.1 l/100 km and 8.50 a litre`,
          measured: false,
        },
        { label: 'SESSIONS', value: '6', note: 'completed charging sessions', measured: true },
        {
          label: 'RENEWABLE SHARE',
          value: '41%',
          note: 'only sites where Tropos meters the solar; home excluded',
          measured: false,
        },
      ],
      energyBars: ENERGY_BY_MONTH.map(([label, v]) => ({
        label,
        height: Math.round((v / ENERGY_BAR_SCALE) * ENERGY_BAR_MAX_PX),
        current: label === 'SEP',
      })),
      splitRows: SPLIT_ROWS,

      services: SERVICES,
      retention: RETENTION,
      devices: DEVICES,

      issueReasons: ISSUE_REASONS.map((label, i) => ({ label, selected: issueIx === i })),
      issueReasonLabel: ISSUE_REASONS[issueIx],
      issueSent,

      sites: ALL_SITES,
      filteredSites,
      selectedSite: siteById(selectedId),
      selectedId,
      query,
      netFilter,
      onlyAvail,
      dcOnly,
      publicOnly,
      mapMode,
      routeId,
      route,
      favs,
      nearestSite: filteredSites[0] ?? ALL_SITES[0],

      goWelcome: () => go('welcome'),
      goSignIn: () => go('signin'),
      goVehicle: () => go('vehicle'),
      goHome: () => go('home'),
      goMap: () => go('map'),
      goStation: () => go('station'),
      goScan: () => go('scan'),
      goSession: () => go('session'),
      goComplete: () => go('complete'),
      goHistory: () => go('history'),
      goAccount: () => go('account'),
      goWallet: () => go('wallet'),
      goTopup: () => {
        setTopupDone(false);
        go('topup');
      },
      goNotifications: () => go('notifications'),
      goRewards: () => go('rewards'),
      goGarage: () => go('garage'),
      goHomeCharge: () => go('homecharge'),
      goIssue: () => {
        setReceipt(null);
        setIssueSent(false);
        go('issue');
      },
      goConnect: () => go('connect'),
      goConsent: () => go('consent'),
      goEv: () => go('ev'),
      goAnalytics: () => go('analytics'),
      goPermissions: () => go('permissions'),
      goPrivacy: () => go('privacy'),
      goSessions: () => go('sessions'),
      goDirections: (id?: string) => {
        const target = id ?? selectedId;
        setSelectedId(target);
        setRouteId(target);
        setRouteState(null);
        go('directions');
      },
      logOut,
      live: IS_LIVE,
      sessionSoc: ls ? '—' : String(roundedSoc),
      sessionChargerLine: ls ? `Connector ${ls.connectorNo} · CCS2 · Kona Electric` : 'GND-GA-01 · CCS2 · Kona Electric',
      sessionWindow: ls ? `${lsSite?.name ?? ls.siteId} · connector ${ls.connectorNo}\n${day(ls.startedAt)}, ${hhmm(ls.startedAt)} — ${hhmm(ls.endedAt)}` : '',
      invoiceLine: ls ? `Sandbox receipt ${ls.id} · tariff ${ls.price?.tariffVersionId ?? '—'} · not a tax invoice` : 'Tax invoice INV-90418 · REAP Charge Ltd. · TIN 473-00-1182',
      co2Line: `≈ ${Math.round(ls ? co2Kg : 18)} kg CO₂ avoided vs petrol`,
      paidLine: ls ? 'Paid from Tropos wallet (sandbox)' : 'Paid with Visa ···· 4417',
      settledLabel: ls ? (ls.state === 'completed' ? 'SETTLED' : 'PENDING') : 'SETTLED',
      phase: livePhase,
      liveError,
      dismissLiveError: () => setLiveError(null),

      startSession,
      stopSession,
      resumeSession: () => setResumed(true),
      closeDeclined: () => setDeclined(false),
      payFromBalance,
      toggleCurrency: () => setCurrency((c) => (c === 'USD' ? 'XCD' : 'USD')),
      openReceipt: (s: HistorySession) => setReceipt({ ...s }),
      closeReceipt: () => setReceipt(null),
      toggleAutoTopUp: () => setAutoTopUp((v) => !v),
      pickTopup: (amount: number) => {
        setTopupPick(amount);
        setTopupDone(false);
      },
      confirmTopup: () => {
        setBalanceXcd((b) => b + topupPick);
        setTopupDone(true);
      },
      markAllRead: () => setUnread(0),
      resetUnread: () => setUnread(2),
      copyCode,
      selectVehicle: setActiveVehicle,
      toggleSchedule: () => setSchedule((v) => !v),
      toggleSolar: () => setSolar((v) => !v),
      toggleScope: (key: Scope['key']) => {
        if (key === 'battery' || key === 'info') return; // required scopes are inert
        setPerms((p) => ({ ...p, [key]: !p[key as keyof typeof p] }));
      },
      authoriseVehicle: () => {
        setScenarioState('normal');
        go('ev');
      },
      refreshVehicle: () => setScenarioState('normal'),
      pickIssueReason: setIssueIx,
      sendIssue: () => setIssueSent(true),
      selectSite: setSelectedId,
      openStation: (id: string) => {
        setSelectedId(id);
        go('station');
      },
      setQuery: (next: string) => {
        setQueryState(next);
        // Typing clears the selection so the map refits to the new results.
        setSelectedId('');
      },
      setNetFilter: (n: NetFilter) => setNetFilterState((cur) => (cur === n ? 'all' : n)),
      toggleOnlyAvail: () => setOnlyAvail((v) => !v),
      toggleDcOnly: () => setDcOnly((v) => !v),
      togglePublicOnly: () => setPublicOnly((v) => !v),
      clearFilters: () => {
        setQueryState('');
        setNetFilterState('all');
        setOnlyAvail(false);
        setDcOnly(false);
        setPublicOnly(false);
      },
      setMapMode: setMapModeState,
      setRoute: setRouteState,
      toggleFav: (id: string) => setFavs((f) => ({ ...f, [id]: !f[id] })),
      setScenario,
      formatMoney,
    };
  }, [
    screen,
    currency,
    charging,
    t,
    soc,
    receipt,
    scenario,
    declined,
    resumed,
    balanceXcd,
    autoTopUp,
    topupPick,
    topupDone,
    unread,
    copied,
    activeVehicle,
    schedule,
    solar,
    perms,
    issueIx,
    issueSent,
    selectedId,
    query,
    netFilter,
    onlyAvail,
    dcOnly,
    publicOnly,
    mapMode,
    routeId,
    route,
    favs,
    liveSession,
    liveError,
    sitesV,
    go,
    logOut,
    startSession,
    stopSession,
    payFromBalance,
    copyCode,
    setScenario,
    formatMoney,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppStateProvider');
  return ctx;
}
