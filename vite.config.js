import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// The lesson handouts live in handouts/; the course pages link to them, so the built site needs them.
const handouts = {
  name: 'handouts',
  apply: 'build',
  generateBundle() {
    for (const f of readdirSync('handouts')) {
      if (/^lesson-\d+\.pdf$/.test(f)) this.emitFile({ type: 'asset', fileName: `handouts/${f}`, source: readFileSync(`handouts/${f}`) });
    }
  },
};

// Pure static site: everything (including running the Arduino sketch) happens in the browser,
// so `npm run build` → dist/ deploys as-is to Vercel or any static host.
export default defineConfig({
  plugins: [handouts],
  server: { port: 5173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: { main: 'index.html', learn: 'learn.html', home: 'home.html', course: 'course.html', teach: 'teach/index.html' } },
  },
});
