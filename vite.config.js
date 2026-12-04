import { defineConfig } from 'vite';

// Pure static site: everything (including running the Arduino sketch) happens in the browser,
// so `npm run build` → dist/ deploys as-is to Vercel or any static host.
export default defineConfig({
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
