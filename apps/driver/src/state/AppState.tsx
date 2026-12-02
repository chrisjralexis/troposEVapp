import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ALL_SITES, DerivedSite, NetworkId, ROAD_FACTOR, siteById } from '../data/sites';
import { avoidedTransportKg, emissionFactor, freshness, fromMinor, money as sharedMoney, splitInclusiveTax, toMinor } from '@tropos/shared';
import { siteById as currentSite } from '../data/sites';
import { BackHandler, Platform } from 'react-native';
import { backTarget, nextStack } from './navigation';
import { IS_LIVE } from '../data/live';
import { useLiveDriver, type LiveDriver, type LiveHistoryItem } from './useLiveDriver';
import { initialsOf, lastChargedLine, liveRetention, liveServices, monthSummary } from './liveMapping';
import { useStationFilters } from './useStationFilters';
import { useDemoCharging } from './useDemoCharging';
import {
  ISSUE_REASONS, SCOPE_DEFS, ENERGY_BY_MONTH, ENERGY_BAR_SCALE, ENERGY_BAR_MAX_PX, SPLIT_ROWS, SERVICES, RETENTION, DEVICES, VEHICLE_LINK_LABEL, RAW_SESSIONS, SESSIONS, TOPUP_AMOUNTS,
} from '../data/demo';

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
  /** Road km when `source = road`; straight-line km when `unavailable`. */
  km: number;
  /** Drive time from the routing service. `null` when there is no road route: never estimated. */
  mins: number | null;
  /** `road` = route from the configured routing service; `unavailable` = none configured or it failed. */
  source: 'road' | 'unavailable';
  reason?: 'not_configured' | 'failed';
  provider?: string | null;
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
  /** Live mode: the Core session behind this receipt (refund requests). */
  sessionId?: string;
  siteId?: string;
  receiptNumber?: string | null;
  paymentStatus?: string | null;
}

export interface Receipt extends HistorySession {}
export type { LiveHistoryItem };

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
  /** Fleet assignment set in Tropos Operations (live mode). */
  assignment?: string;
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
  /** Month section heading, totals (live: from the driver's completed sessions this month). */
  monthLabel: string;
  monthKwhTotal: string;
  monthSessions: string;
  /** Signed-in person (live: from Core; demo: the design persona). */
  profile: { name: string; firstName: string; initials: string; email: string };
  /** Home vehicle card. soc null = not reported (shown as "—", never a guess). */
  homeVehicle: { name: string; meta: string; soc: number | null; rangeLabel: string; lastCharged: string };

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
  /** Live: Core support-case id once the report is filed. */
  issueRef: string | null;
  /** Live: which receipt/session the report is about. */
  issueAbout: string | null;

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
  /** Live-mode domain API (auth, notifications, privacy, receipts, scanning). Screens use it directly
   *  rather than through more AppState fields. */
  liveDriver: LiveDriver;
  activeVehicleIndex: number;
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
  /** Live: start on the exact charger/connector resolved from a scanned or typed code. */
  startScanned: (r: { siteId: string; chargerId: string; connectorNo: number }) => Promise<void>;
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
  sendIssue: (note?: string) => void;
  /** Live: the driver's support cases and refund requests (with operator decisions). */
  supportCases: any[];
  refreshLive: () => void;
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
  // Domain hooks: live Core data, station finder, demo charging simulation.
  const live = useLiveDriver();
  const stations = useStationFilters(live.sitesV);
  const [scenario, setScenarioState] = useState<Scenario>('normal');
  const demo = useDemoCharging(scenario);

  // Navigation and UI state.
  const [screen, setScreen] = useState<Screen>('welcome');
  const [currency, setCurrency] = useState<Currency>('XCD');
  const [charging, setCharging] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [declined, setDeclined] = useState(false);
  const [paidFromBalance, setPaidFromBalance] = useState(false);
  const [unread, setUnread] = useState(2);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Wallet (demo values; live values come from useLiveDriver).
  const [demoBalanceXcd, setDemoBalanceXcd] = useState(184.5);
  const [autoTopUp, setAutoTopUp] = useState(true);
  const [topupPick, setTopupPick] = useState(100);
  const [topupDone, setTopupDone] = useState(false);

  // Vehicle, consent and home-charging preferences.
  const [activeVehicle, setActiveVehicle] = useState(0);
  const [schedule, setSchedule] = useState(true);
  const [solar, setSolar] = useState(false);
  const [perms, setPerms] = useState({ info: true, odo: true, loc: false, ctrl: false });

  // Issue reporting: which session the report is about, and the case id once sent.
  const [issueIx, setIssueIx] = useState(0);
  const [issueSent, setIssueSent] = useState(false);
  const [issueTarget, setIssueTarget] = useState<{ sessionId: string; siteId: string; costXcd: number } | null>(null);
  const [issueRef, setIssueRef] = useState<string | null>(null);

  useEffect(() => () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }, []);

  const { t, soc, resumed } = demo;
  const { selectedId } = stations.state;
  const liveSession = IS_LIVE ? live.session : null;
  const balanceXcd = IS_LIVE ? live.balanceXcd ?? 0 : demoBalanceXcd;

  const startSession = useCallback(() => {
    if (IS_LIVE) {
      void live.start(selectedId, activeVehicle).then((ok) => { if (ok) { setScreen('session'); setCharging(true); } });
      return;
    }
    if (scenario === 'declined' && !paidFromBalance) { setDeclined(true); return; }
    setScreen('session');
    setCharging(true);
    demo.begin();
  }, [scenario, paidFromBalance, demo, live, selectedId, activeVehicle]);

  const payFromBalance = useCallback(() => {
    setDeclined(false);
    setPaidFromBalance(true);
    setScreen('session');
    setCharging(true);
    demo.begin();
  }, [demo]);

  const stopSession = useCallback(() => {
    if (IS_LIVE && live.session) {
      void live.stop().then(() => { setCharging(false); setScreen('complete'); });
      return;
    }
    demo.stop();
    setScreen('complete');
    setCharging(false);
  }, [demo, live]);

  const setScenario = useCallback((next: Scenario) => {
    demo.reset();
    setScenarioState(next);
    setDeclined(false);
    setPaidFromBalance(false);
    setCharging(false);
    // The vehicle-data scenarios are about the car, so they land on My EV.
    setScreen(next === 'stale' || next === 'lost' ? 'ev' : 'home');
  }, [demo]);

  const logOut = useCallback(() => {
    if (IS_LIVE) void live.signOut();
    demo.reset();
    setScreen('welcome');
    setCharging(false);
    setReceipt(null);
    setDeclined(false);
  }, [demo, live]);

  // Live: a session still in progress (app restarted, connection dropped) reopens on the Session screen;
  // a signed-out driver lands on Sign in rather than an empty account.
  useEffect(() => {
    if (IS_LIVE && live.recovered) { setScreen('session'); setCharging(true); }
  }, [live.recovered]);
  useEffect(() => {
    if (IS_LIVE && live.auth === 'sign-in-required') setScreen((cur) => (cur === 'welcome' || cur === 'signin' ? cur : 'signin'));
  }, [live.auth]);

  const copyCode = useCallback(() => {
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
  }, []);

  // Navigation history: forward navigation pushes, "back" pops (see navigation.ts for the rules).
  const navStack = useRef<Screen[]>([]);
  const go = useCallback((s: Screen) => setScreen((cur) => { navStack.current = nextStack(navStack.current, cur, s); return s; }), []);
  const goBack = useCallback((): boolean => {
    const t = backTarget(navStack.current, screen);
    if (!t) return false;
    navStack.current = t.stack;
    setScreen(t.screen);
    return true;
  }, [screen]);
  // Android system back: previous screen; at Home or Welcome the OS default (leave the app) applies.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack]);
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
    // Live: the tariff version in force at the selected (or charging) site, as published in Operations.
    const priceSite = currentSite(ls?.siteId ?? selectedId);
    const tariffXcd = IS_LIVE ? priceSite?.price ?? TARIFF_XCD : TARIFF_XCD;
    const finalGrossXcd = ls?.price ? fromMinor(ls.price.gross) : fromMinor(sharedMoney(toMinor(finalKwhNum * tariffXcd)));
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

    const demoVehicles: Vehicle[] = [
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

    const liveMonth = monthSummary(live.history, new Date());
    // Live: the driver's own and assigned fleet vehicles from Tropos Core. Battery level is shown only
    // when the vehicle reports it; otherwise "—" (never a guess).
    const vehicles: Vehicle[] = IS_LIVE && live.vehicles.length
      ? live.vehicles.map((v, i) => {
          const mine = live.history.filter((h) => h.vehicle === v.model);
          const fr = freshness(v.soc.observedAt, 3600);
          const link: VehicleLink = !v.telematics.linked ? 'manual' : fr === 'live' ? 'live' : fr === 'stale' ? 'stale' : 'lost';
          return {
            name: v.model, plate: v.plate, battery: `${v.batteryKwh} kWh`, connector: v.inlet,
            soc: v.soc.value == null || link === 'lost' ? null : Math.round(v.soc.value),
            monthKwh: mine.reduce((acc, h) => acc + (Number(h.kwh) || 0), 0).toFixed(0), monthCostXcd: mine.reduce((acc, h) => acc + h.costXcd, 0), sessions: String(mine.length),
            active: activeVehicle === i, link,
            linkLabel: link === 'manual' ? VEHICLE_LINK_LABEL.manual : `${link === 'live' ? 'LIVE' : link === 'stale' ? 'DATA STALE' : 'NO RECENT DATA'} · ${(v.telematics.provider ?? 'vehicle').toUpperCase()}${v.ownership === 'fleet' ? ' · FLEET' : ''}`,
            assignment: v.assignment ? `Fleet vehicle · ${v.assignment.departureAt ? 'departs ' + hhmm(v.assignment.departureAt) : 'no departure set'}${v.assignment.requiredSocPct != null ? ' · needs ' + v.assignment.requiredSocPct + '%' : ''}` : undefined,
          };
        })
      : demoVehicles;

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
      sessions: IS_LIVE ? live.history : SESSIONS,
      scenario,

      soc: roundedSoc,
      socPct: `${roundedSoc}%`,
      range: Math.round(roundedSoc * 3.9),
      ringOffset: IS_LIVE && liveSession ? 641 : 641 - (641 * roundedSoc) / 100,
      power: ls ? (ls.powerKw.value == null ? '—' : ls.powerKw.value.toFixed(1)) : t < 2 ? '12.4' : roundedSoc > 80 ? '31.7' : '57.2',
      kwh: kwhNum.toFixed(1),
      elapsed: `${mm}:${ss}`,
      cost: ls?.price ? money(fromMinor(ls.price.gross), currency) : money(kwhNum * tariffXcd, currency),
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

      priceKwh: money(tariffXcd, currency),
      idleFee: money(IS_LIVE ? priceSite?.idle ?? 0 : 0.5, currency),
      hold: money(150, currency),
      monthSpend: money(IS_LIVE ? liveMonth.spendXcd : 263, currency),
      monthLabel: IS_LIVE ? liveMonth.label : 'SEPTEMBER',
      monthKwhTotal: IS_LIVE ? liveMonth.kwh : '142',
      monthSessions: IS_LIVE ? liveMonth.sessions : '6',
      profile: IS_LIVE && live.me
        ? { name: live.me.displayName, firstName: live.me.displayName.split(' ')[0] ?? live.me.displayName, initials: initialsOf(live.me.displayName), email: live.me.email }
        : IS_LIVE ? { name: '—', firstName: '', initials: '—', email: '—' } : { name: 'Anderson Charles', firstName: 'Anderson', initials: 'AC', email: 'a.charles@example.gd' },
      homeVehicle: IS_LIVE
        ? (() => {
            const v = live.vehicles[activeVehicle] ?? live.vehicles[0];
            const shown = vehicles[activeVehicle] ?? vehicles[0];
            if (!v) return { name: 'No vehicle yet', meta: 'Add one in Garage', soc: null, rangeLabel: '—', lastCharged: lastChargedLine(live.history, new Date()) };
            return { name: v.model, meta: `${v.plate} · ${v.batteryKwh} kWh`, soc: shown?.soc ?? null,
              rangeLabel: shown?.soc == null || v.range.value == null ? 'BATTERY LEVEL NOT REPORTED' : `${Math.round(v.range.value)} km range`,
              lastCharged: lastChargedLine(live.history, new Date()) };
          })()
        : { name: 'Kona Electric', meta: 'G 4182 · 64 kWh', soc: roundedSoc, rangeLabel: `${Math.round(roundedSoc * 3.9)} km range`, lastCharged: 'Last charged 2 days ago · REAP Charge Grand Anse' },

      isOffline: scenario === 'offline',
      faultActive: scenario === 'fault',
      declinedOpen: declined || (IS_LIVE && live.declined),

      balance: money(balanceXcd, currency),
      balanceKwh: Math.round(balanceXcd / tariffXcd),
      autoTopUp,
      autoAmount: money(200, currency),
      autoThreshold: money(50, currency),
      topupOptions: TOPUP_AMOUNTS.map((amount) => ({
        amount,
        label: money(amount, currency),
        kwh: Math.round(amount / tariffXcd),
        selected: topupPick === amount,
      })),
      // Live sandbox: the simulated provider charges no card fee, so none is shown.
      topupFee: money(IS_LIVE ? 0 : topupPick * 0.025, currency),
      topupTotal: money(IS_LIVE ? topupPick : topupPick * 1.025, currency),
      topupDone,

      unreadCount: IS_LIVE ? live.unread : unread,
      unreadLabel: (IS_LIVE ? live.unread : unread) > 0 ? `${IS_LIVE ? live.unread : unread} new` : 'All read',
      hasUnread: (IS_LIVE ? live.unread : unread) > 0,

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

      // Live: from the person's actual consents and the retention the platform applies (never design copy).
      services: IS_LIVE ? liveServices(live.privacy, live.vehicles) : SERVICES,
      retention: IS_LIVE && live.privacy?.retention ? liveRetention(live.privacy) : RETENTION,
      devices: DEVICES,

      issueReasons: ISSUE_REASONS.map((label, i) => ({ label, selected: issueIx === i })),
      issueReasonLabel: ISSUE_REASONS[issueIx],
      issueSent,
      issueRef,
      issueAbout: issueTarget ? `About ${receipt?.receiptNumber ?? issueTarget.sessionId}` : null,

      sites: stations.sites,
      filteredSites: stations.filteredSites,
      selectedSite: stations.selectedSite,
      ...stations.state,
      nearestSite: stations.nearestSite,

      goBack,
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
        // From a receipt, the report is about that session; from Complete, about the live session just ended.
        const target = receipt?.sessionId
          ? { sessionId: receipt.sessionId, siteId: receipt.siteId ?? '', costXcd: receipt.costXcd }
          : liveSession ? { sessionId: liveSession.id, siteId: liveSession.siteId, costXcd: liveSession.price ? fromMinor(liveSession.price.gross) : 0 } : null;
        setIssueTarget(target);
        setReceipt(null);
        setIssueSent(false);
        setIssueRef(null);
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
        stations.actions.directionsTo(id ?? selectedId);
        go('directions');
      },
      logOut,
      live: IS_LIVE,
      liveDriver: live,
      activeVehicleIndex: activeVehicle,
      sessionSoc: ls ? '—' : String(roundedSoc),
      sessionChargerLine: ls ? `Connector ${ls.connectorNo} · CCS2 · Kona Electric` : 'GND-GA-01 · CCS2 · Kona Electric',
      sessionWindow: ls ? `${lsSite?.name ?? ls.siteId} · connector ${ls.connectorNo}\n${day(ls.startedAt)}, ${hhmm(ls.startedAt)} — ${hhmm(ls.endedAt)}` : '',
      invoiceLine: ls ? `Sandbox receipt ${(ls as { receiptNumber?: string | null }).receiptNumber ?? ls.id} · tariff ${ls.price?.tariffVersionId ?? '—'} · not a tax invoice` : 'Tax invoice INV-90418 · REAP Charge Ltd. · TIN 473-00-1182',
      co2Line: `≈ ${Math.round(ls ? co2Kg : 18)} kg CO₂ avoided vs petrol`,
      paidLine: ls ? 'Paid from Tropos wallet (sandbox)' : 'Paid with Visa ···· 4417',
      settledLabel: ls ? (ls.state === 'completed' ? 'SETTLED' : 'PENDING') : 'SETTLED',
      phase: livePhase,
      liveError: live.error,
      dismissLiveError: live.dismissError,

      startSession,
      startScanned: async (r: { siteId: string; chargerId: string; connectorNo: number }) => {
        if (await live.startScanned(r, activeVehicle)) { setScreen('session'); setCharging(true); }
      },
      stopSession,
      resumeSession: demo.resume,
      closeDeclined: () => { setDeclined(false); live.closeDeclined(); },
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
        if (IS_LIVE) { void live.topup(topupPick).then((ok) => setTopupDone(ok)); return; }
        setDemoBalanceXcd((b) => b + topupPick);
        setTopupDone(true);
      },
      markAllRead: () => { if (IS_LIVE) void live.markAllRead(); else setUnread(0); },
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
        if (IS_LIVE) {
          // Map the design's scope toggles onto the read-only consent scopes. "Remote commands" has no
          // scope: Tropos does not request vehicle control.
          const scopes: ('soc' | 'range' | 'charge_state' | 'location' | 'odometer')[] = ['soc', 'range', 'charge_state'];
          if (perms.odo) scopes.push('odometer');
          if (perms.loc) scopes.push('location');
          void live.grantTelematics(activeVehicle, scopes).then((ok) => { if (ok) go('ev'); });
          return;
        }
        go('ev');
      },
      refreshVehicle: () => setScenarioState('normal'),
      pickIssueReason: setIssueIx,
      sendIssue: (note = '') => {
        if (!IS_LIVE) { setIssueSent(true); return; }
        void live.reportIssue(issueIx, ISSUE_REASONS[issueIx]!, note, issueTarget).then((id) => { if (id) { setIssueRef(id); setIssueSent(true); } });
      },
      supportCases: live.cases,
      refreshLive: () => { void live.refresh(); void live.refreshSites(); },
      selectSite: stations.actions.selectSite,
      openStation: (id: string) => {
        stations.actions.selectSite(id);
        go('station');
      },
      setQuery: stations.actions.setQuery,
      setNetFilter: stations.actions.setNetFilter,
      toggleOnlyAvail: stations.actions.toggleOnlyAvail,
      toggleDcOnly: stations.actions.toggleDcOnly,
      togglePublicOnly: stations.actions.togglePublicOnly,
      clearFilters: stations.actions.clearFilters,
      setMapMode: stations.actions.setMapMode,
      setRoute: stations.actions.setRoute,
      toggleFav: stations.actions.toggleFav,
      setScenario,
      formatMoney,
    };
  }, [
    screen, currency, charging, t, soc, resumed, receipt, scenario, declined, balanceXcd, autoTopUp, topupPick, topupDone,
    unread, copied, activeVehicle, schedule, solar, perms, issueIx, issueSent, issueTarget, issueRef, selectedId,
    stations, live, demo, go, logOut, startSession, stopSession, payFromBalance, copyCode, setScenario, formatMoney,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppStateProvider');
  return ctx;
}
