// Job handlers run by the engine. Each is idempotent: a retry after a partial failure is safe.
import type { Deps } from '../modules/common';
import type { JobHandler } from './jobs';
import { runMonitor } from './monitor';
import { retentionSweep } from '../modules/privacy';
import { generateMaintenance, runScheduledReports } from '../modules/maintenance';
import { deliverPush } from '../modules/driver';

export function jobHandlers(deps: Deps, extra: Record<string, JobHandler> = {}): Record<string, JobHandler> {
  return {
    'monitor.check': async () => { await runMonitor(deps); },
    'retention.sweep': async () => { await retentionSweep(deps); },
    'maintenance.generate': async () => { await generateMaintenance(deps); },
    'reports.scheduled': async () => { await runScheduledReports(deps); },
    'notify.push': async (payload) => { await deliverPush(deps, payload); },
    ...extra,
  };
}
