// Typed client for the Tropos Core API (v1). Runtime-agnostic: React Native,
// browsers and Node 18+ (global fetch). No retries on mutations — they use
// idempotency keys so a caller may safely repeat them itself.

import type {
  ApiError, CommandDto, EnergySiteSummaryDto, ErrorCode, Me, Money, SessionDto, SiteDto, VehicleDto,
  StartSessionRequest, ChargerCommandRequest, RefundRequest, ConsentGrantRequest, SupportCaseRequest,
} from '@tropos/shared';

export class TroposApiError extends Error {
  constructor(public status: number, public code: ErrorCode | 'network' | 'timeout', message: string, public correlationId?: string, public details?: unknown) {
    super(message);
    this.name = 'TroposApiError';
  }
}

export interface ClientOptions {
  baseUrl: string;
  getToken?: () => string | null | Promise<string | null>;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export function idempotencyKey(prefix = 'k'): string {
  const rnd = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rnd}`;
}

export type SessionListItem = { id: string; siteId: string; siteName: string; state: string; vehicleId: string | null; requestedAt: string; endedAt: string | null; energyKwh: number | null; gross: Money | null; simulated: boolean };
export type SessionView = SessionDto & { failureReason: string | null };
export interface EnergySiteDetail extends EnergySiteSummaryDto {
  bucket: 'day' | 'hour'; timezone: string;
  series: { t: string; generationKwh: number; consumptionKwh: number; gridImportKwh: number; gridExportKwh: number; batterySocPct: number | null; complete: boolean }[];
  alarms: { id: string; deviceId: string | null; severity: string; message: string; source: string; raisedAt: string; clearedAt: string | null }[];
  workOrders: { id: string; kind: string; title: string; state: string; dueOn: string | null; alarmId: string | null }[];
  integrations: { deviceId: string; adapter: string; assessment: { vendor: string; status: string; paths: string[]; limitations: string[] } | null }[];
}
export interface Recommendations {
  mode: 'recommend'; controlEnabled: false; methodology: string; chargingSiteId: string | null;
  recommendations: { kind: string; title: string; rationale: string; source: string }[];
  hourly: { hour: number; surplusKw: number }[];
}

export function createTroposClient(opts: ClientOptions) {
  const f = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, '');

  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    const token = opts.getToken ? await opts.getToken() : null;
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl?.abort(), opts.timeoutMs ?? 10_000);
    let res: Response;
    try {
      res = await f(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl?.signal });
    } catch (e) {
      const aborted = (e as Error)?.name === 'AbortError';
      throw new TroposApiError(0, aborted ? 'timeout' : 'network', aborted ? 'The Tropos service did not respond in time' : 'Cannot reach the Tropos service');
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = (json as ApiError | null)?.error;
      throw new TroposApiError(res.status, err?.code ?? 'internal', err?.message ?? `HTTP ${res.status}`, err?.correlationId, err?.details);
    }
    return json as T;
  }

  const qs = (q: Record<string, string | undefined>) => {
    const e = Object.entries(q).filter(([, v]) => v != null) as [string, string][];
    return e.length ? `?${e.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}` : '';
  };

  return {
    meta: () => call<{ environment: string; simulation: Record<string, boolean>; notice: string; energyControlEnabled: boolean }>('GET', '/v1/meta'),
    devLogin: (email: string) => call<{ token: string; expiresIn: number }>('POST', '/v1/auth/dev-login', { email }),
    me: () => call<Me>('GET', '/v1/me'),
    sites: () => call<{ data: SiteDto[]; simulated: boolean }>('GET', '/v1/sites'),
    site: (id: string) => call<SiteDto>('GET', `/v1/sites/${encodeURIComponent(id)}`),
    startSession: (req: Omit<StartSessionRequest, 'idempotencyKey' | 'paymentMethod'> & { idempotencyKey?: string; paymentMethod?: StartSessionRequest['paymentMethod'] }) =>
      call<SessionView>('POST', '/v1/sessions', { paymentMethod: 'wallet', ...req, idempotencyKey: req.idempotencyKey ?? idempotencyKey('ses') }),
    session: (id: string) => call<SessionView>('GET', `/v1/sessions/${encodeURIComponent(id)}`),
    stopSession: (id: string) => call<SessionView>('POST', `/v1/sessions/${encodeURIComponent(id)}/stop`),
    sessions: (scope: 'mine' | 'tenant' = 'mine') => call<{ data: SessionListItem[] }>('GET', `/v1/sessions${qs({ scope })}`),
    wallet: () => call<{ balance: Money; ledger: unknown[]; simulated: boolean }>('GET', '/v1/wallet'),
    topup: (amountMinor: number, key = idempotencyKey('top')) => call<{ balance: Money }>('POST', '/v1/wallet/topups', { amountMinor, idempotencyKey: key }),
    vehicles: (scope: 'mine' | 'tenant' = 'mine') => call<{ data: VehicleDto[] }>('GET', `/v1/vehicles${qs({ scope })}`),
    grantConsent: (req: ConsentGrantRequest) => call<{ id: string }>('POST', '/v1/consents', req),
    revokeConsent: (id: string) => call<{ id: string; revokedAt: string; telemetryRowsErased: number }>('POST', `/v1/consents/${encodeURIComponent(id)}/revoke`),
    chargerCommand: (chargerId: string, req: Omit<ChargerCommandRequest, 'idempotencyKey'> & { idempotencyKey?: string }) =>
      call<CommandDto>('POST', `/v1/chargers/${encodeURIComponent(chargerId)}/commands`, { ...req, idempotencyKey: req.idempotencyKey ?? idempotencyKey('cmd') }),
    refund: (paymentId: string, req: Omit<RefundRequest, 'idempotencyKey'> & { idempotencyKey?: string }) =>
      call<{ id: string; paymentStatus: string }>('POST', `/v1/payments/${encodeURIComponent(paymentId)}/refunds`, { ...req, idempotencyKey: req.idempotencyKey ?? idempotencyKey('rfd') }),
    reportIssue: (req: SupportCaseRequest) => call<{ id: string; routedTo: string }>('POST', '/v1/support/cases', req),
    energySites: (q: { from?: string; to?: string } = {}) => call<{ data: EnergySiteSummaryDto[]; portfolio: { sites: number; dcKwp: number; generationKwh: number; avoidedKgCo2: number; openAlarms: number; estimatedSavings: Money }; simulated: boolean }>('GET', `/v1/energy/sites${qs(q)}`),
    energySite: (id: string, q: { from?: string; to?: string; bucket?: 'day' | 'hour' } = {}) => call<EnergySiteDetail>('GET', `/v1/energy/sites/${encodeURIComponent(id)}${qs(q)}`),
    recommendations: (id: string) => call<Recommendations>('GET', `/v1/energy/sites/${encodeURIComponent(id)}/recommendations`),
    workOrders: () => call<{ data: { id: string; energySiteId: string | null; kind: string; title: string; state: string; dueOn: string | null }[] }>('GET', '/v1/work-orders'),
    nationalReport: (q: { from?: string; to?: string } = {}) => call<Record<string, unknown>>('GET', `/v1/reports/national${qs(q)}`),
    operatorReport: (q: { from?: string; to?: string } = {}) => call<Record<string, unknown>>('GET', `/v1/reports/operator${qs(q)}`),
    vendors: () => call<{ data: unknown[] }>('GET', '/v1/integrations/vendors'),
  };
}

export type TroposClient = ReturnType<typeof createTroposClient>;
