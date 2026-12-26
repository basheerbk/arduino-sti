import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { blog, blogInputs } from './scripts/blog-pages.mjs';
import { mlPages, mlInputs } from './scripts/ml-pages.mjs';
import { licenses } from './scripts/licenses.mjs';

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

// The bare address is the home page, and with one of these it is the simulator. Same rules as vercel.json.
const SIMULATOR = ['practice', 'start', 'class'];
const front = (server) => {
  server.middlewares.use((req, _res, next) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/') req.url = `/${SIMULATOR.some((q) => url.searchParams.has(q)) ? 'simulator' : 'home'}.html${url.search}`;
    next();
  });
};
const frontPage = { name: 'front-page', configureServer: front, configurePreviewServer: front };

// Pure static site: everything (including running the Arduino sketch) happens in the browser,
// so `npm run build` → dist/ deploys as-is to Vercel or any static host.
export default defineConfig({
  plugins: [handouts, frontPage, blog(), mlPages(), licenses()],
  server: { port: 5173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: { main: 'simulator.html', learn: 'learn.html', home: 'home.html', course: 'course.html', teach: 'teach/index.html', admin: 'admin/index.html', org: 'org/index.html', ...mlInputs(), ...blogInputs() } },
  },
});
