import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// /api is proxied to the Core API so the app works unchanged locally and on Replit.
const target = process.env.TROPOS_API_PROXY ?? 'http://localhost:4000';
const proxy = { '/api': { target, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/api/, '') } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5176, host: '0.0.0.0', proxy, allowedHosts: true },
  preview: { port: 5176, host: '0.0.0.0', proxy, allowedHosts: true },
});
