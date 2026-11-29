import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app';
import { buildDeps } from '../src/server';

// API contract test: docs/api/openapi.yaml and the implemented routes must match exactly.
describe('OpenAPI contract', () => {
  it('every documented operation is implemented and every route is documented', async () => {
    const spec = readFileSync(new URL('../../../docs/api/openapi.yaml', import.meta.url), 'utf8');
    const documented = new Set<string>();
    let path = '';
    for (const line of spec.split('\n')) {
      const p = line.match(/^ {2}(\/[^:]*):\s*$/);
      if (p) { path = p[1]!.replace(/\{(\w+)\}/g, ':$1'); continue; }
      const m = line.match(/^ {4}(get|post|put|patch|delete):/);
      if (m && path) documented.add(`${m[1]!.toUpperCase()} ${path}`);
    }
    const deps = await buildDeps({ TROPOS_ENV: 'test' } as NodeJS.ProcessEnv);
    const app = createApp(deps);
    const implemented = new Set(app.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`));
    await deps.db.close();
    expect([...documented].filter((d) => !implemented.has(d))).toEqual([]);
    expect([...implemented].filter((i) => !documented.has(i))).toEqual([]);
  });
});
