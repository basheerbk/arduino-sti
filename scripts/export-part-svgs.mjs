// Exports every component in the parts catalog as a standalone SVG file, exactly as the
// simulator draws it (default settings, not running). Needs the simulator running (npm run dev).
//
//   node scripts/export-part-svgs.mjs
//
// Output: part-svgs/<part-name>.svg (the simulator's parts), part-svgs/more/<name>.svg (the other
// parts in @wokwi/elements, which the simulator doesn't use), and part-svgs/index.html to view all.
import { mkdirSync, writeFileSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './lib/browser.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'part-svgs');
const preview = process.argv.includes('--preview') ? process.argv[process.argv.indexOf('--preview') + 1] : null;

// Every element the installed Wokwi package defines.
const ELEMENTS = join(ROOT, 'node_modules/@wokwi/elements/dist/esm');
const wokwiTags = readdirSync(ELEMENTS)
  .filter((f) => f.endsWith('-element.js'))
  .flatMap((f) => [...readFileSync(join(ELEMENTS, f), 'utf8').matchAll(/customElement\('(wokwi-[a-z0-9-]+)'\)/g)].map((m) => m[1]))
  .sort();

const { page, close } = await launch({ width: 1600, height: 1200 });
let failed = 0;
try {
  await page.goto();
  await page.waitFor('window.sim');
  const parts = await page.eval(async (wokwiTags) => {
    const { CATALOG, createPartElement } = await import('/src/parts/catalog.js');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff';
    document.body.append(host);
    const out = [];
    const used = new Set(Object.values(CATALOG).map((d) => d.tag));
    const list = [
      ...Object.entries(CATALOG).map(([type, def]) => ({ type, label: def.label, make: () => createPartElement(type, { ...def.defaults }) })),
      ...wokwiTags.filter((tag) => !used.has(tag)).map((tag) => ({ type: tag, label: tag.replace('wokwi-', ''), extra: true, make: () => document.createElement(tag) })),
    ];
    for (const { type, label, extra, make } of list) {
      const el = make();
      host.append(el);
      await el.updateComplete;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const root = el.shadowRoot;
      // The part's drawing is its largest top-level <svg> (the buzzer, for one, also has a small hidden music note).
      const area = (s) => { const r = s.getBoundingClientRect(); return r.width * r.height; };
      const svg = [...(root?.querySelectorAll('svg') ?? [])]
        .filter((s) => !s.parentElement?.closest('svg'))
        .sort((a, b) => area(b) - area(a))[0];
      if (!svg) { out.push({ type, label, extra, error: 'no SVG found' }); el.remove(); continue; }
      // The part's CSS lives outside its <svg> (Lit stylesheets or a <style> tag): copy it inside.
      const sheets = [...(root.adoptedStyleSheets ?? [])].map((s) => [...s.cssRules].map((r) => r.cssText).join('\n'));
      const tags = [...root.querySelectorAll('style')].filter((s) => !svg.contains(s)).map((s) => s.textContent);
      const css = [...sheets, ...tags].join('\n')
        .replace(/:host[^{]*\{[^}]*\}/g, '') // rules for the element box only mean something in the page
        .replace(/\n\s*\n/g, '\n').trim();
      const copy = svg.cloneNode(true);
      if (css) {
        const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        style.textContent = `\n${css}\n`;
        copy.insertBefore(style, copy.firstChild);
      }
      const markup = new XMLSerializer().serializeToString(copy);
      // Check the file renders on its own.
      const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
      const ok = await new Promise((r) => { const img = new Image(); img.onload = () => r(img.naturalWidth > 0); img.onerror = () => r(false); img.src = url; });
      URL.revokeObjectURL(url);
      out.push({ type, label, extra, markup, ok });
      el.remove();
    }
    host.remove();
    return out;
  }, wokwiTags);

  // Only remove what this script made: part-svgs/ may also hold drawings from other sources.
  rmSync(join(OUT, 'more'), { recursive: true, force: true });
  if (existsSync(OUT)) for (const f of readdirSync(OUT)) if (f.endsWith('.svg')) rmSync(join(OUT, f));
  mkdirSync(join(OUT, 'more'), { recursive: true });
  const slug = (s) => s.toLowerCase().replace(/×/g, 'x').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const files = [];
  for (const p of parts) {
    if (p.error || !p.ok) {
      failed++;
      console.log(`FAILED  ${p.label}: ${p.error ?? 'the exported SVG does not render'}`);
      continue;
    }
    const file = `${p.extra ? 'more/' : ''}${slug(p.label)}.svg`;
    writeFileSync(join(OUT, file), `<?xml version="1.0" encoding="UTF-8"?>\n${p.markup}\n`);
    files.push({ file, label: p.label, extra: p.extra });
    console.log(`saved   part-svgs/${file}`);
  }
  // A page that shows every SVG, for a quick look in the browser.
  writeFileSync(join(OUT, 'index.html'), `<!DOCTYPE html>
<meta charset="utf-8"><title>Arduino Uno Simulator: component SVGs</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 24px; background: #f4f5f7; color: #222; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
  figure { margin: 0; background: #fff; border: 1px solid #ddd; border-radius: 8px; padding: 12px; }
  figure div { height: 180px; display: flex; align-items: center; justify-content: center; }
  img { max-width: 100%; max-height: 100%; }
  figcaption { margin-top: 8px; text-align: center; }
</style>
${[['Simulator parts', files.filter((f) => !f.extra)], ['More Wokwi parts', files.filter((f) => f.extra)]]
  .map(([title, list]) => `<h1>${title} (${list.length})</h1>
<div class="grid">
${list.map((f) => `  <figure><div><img src="${f.file}" alt="${f.label}"></div><figcaption>${f.label}<br><small>${f.file}</small></figcaption></figure>`).join('\n')}
</div>`)
  .join('\n')}
`);
  console.log(`saved   part-svgs/index.html (${files.length} parts)`);

  if (preview) {
    // Screenshot of index.html, for checking the export.
    await page.goto(`file:///${join(OUT, 'index.html').replace(/\\/g, '/')}`);
    await page.eval(() => Promise.all([...document.images].map((i) => i.decode())));
    const { cssContentSize: size } = await page.send('Page.getLayoutMetrics');
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 0.6 } });
    writeFileSync(preview, Buffer.from(data, 'base64'));
  }
} finally {
  await close();
}
process.exit(failed ? 1 : 0);
