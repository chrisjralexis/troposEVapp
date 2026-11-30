import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: /api is proxied to the Core API. Production: server.mjs serves dist/ and proxies /api.
const target = process.env.TROPOS_API_PROXY ?? 'http://localhost:4000';
const proxy = { '/api': { target, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/api/, '') } };
export default defineConfig({
  plugins: [react()],
  server: { port: 5175, host: '0.0.0.0', proxy, allowedHosts: true },
  build: { outDir: 'dist', sourcemap: true },
});
