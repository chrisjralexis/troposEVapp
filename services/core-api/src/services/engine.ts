// Background engine (single instance): advances simulated sessions, drains the
// payment outbox and emits simulator heartbeats. In production with several API
// instances, run this as one dedicated worker process (ENGINE=on on one replica).
import type { Deps } from '../modules/common';
import type { ChargingService } from './charging';
import { processOutbox } from './payments';
import { simulatorHeartbeat } from '../modules/sites';

export function startEngine(deps: Deps, svc: ChargingService, opts: { sessionMs?: number; outboxMs?: number; heartbeatMs?: number } = {}) {
  let busy = false;
  const guard = (name: string, fn: () => Promise<unknown>) => async () => {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (e) { console.error(JSON.stringify({ level: 'warn', msg: `engine ${name} failed`, err: (e as Error).message })); } finally { busy = false; }
  };
  const timers = [
    setInterval(guard('sessions', () => svc.tick()), opts.sessionMs ?? 2_000),
    setInterval(guard('outbox', () => processOutbox(deps)), opts.outboxMs ?? 3_000),
    setInterval(guard('heartbeat', () => simulatorHeartbeat(deps)), opts.heartbeatMs ?? 60_000),
  ];
  return () => timers.forEach(clearInterval);
}
