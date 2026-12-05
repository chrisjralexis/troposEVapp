// Each app runs on its own port. Locally: the port itself. On a Replit preview, ports map to the external
  // ports declared in .replit (5174→3001, 4000→3002, 8081→3003, 5176→3004). scripts/tests/replit-ports.test.mjs keeps
  // this table and .replit in step.
  const replit = /replit\.(dev|app)|repl\.co/.test(location.hostname);
  const ports = replit ? { energy: 3001, api: 3002, driver: 3003, transition: 3004 } : { energy: 5174, api: 4000, driver: 8081, transition: 5176 };
  const base = (app) => `${location.protocol}//${location.hostname}:${ports[app]}`;
  for (const a of document.querySelectorAll('a[data-app]')) {
    const app = a.dataset.app;
    a.href = (app === 'energy' || app === 'driver' || app === 'transition') && a.dataset.as ? `${base(app)}/?as=${encodeURIComponent(a.dataset.as)}${a.dataset.hash ?? ''}` : app === 'api' ? `/api${a.dataset.path}` : base(app) + '/';
  }
  const mark = (el, ok, text) => { el.className = `pill ${ok ? 'up' : 'down'}`; el.innerHTML = `<i></i>${text}`; };
  fetch('/api/healthz').then((r) => mark(document.getElementById('api'), r.ok, r.ok ? 'CORE API ONLINE' : 'CORE API UNAVAILABLE'))
    .catch(() => mark(document.getElementById('api'), false, 'CORE API UNAVAILABLE'));
