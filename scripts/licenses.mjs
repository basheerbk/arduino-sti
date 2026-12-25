// /licenses.txt in the built site: the licence text of every package that is in it, because the
// licences (MIT, BSD, Apache, MPL, OFL) ask for that. The list comes from the build itself, so a
// new package is added by itself. So is a new Arduino library in src/arduino/cpp/libs: its notice is
// the comment at the top of the file.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Copied as files or loaded from CSS, so the build does not name them among its modules.
const FILES_FROM = ['@mediapipe/tasks-vision', '@fontsource-variable/plus-jakarta-sans', '@fontsource-variable/noto-sans-malayalam'];
// Read first, because our part drawings and the site's look are theirs.
const FIRST = ['@wokwi/elements'];
const LIBRARIES = 'src/arduino/cpp/libs';

function notice(file) {
  const lines = readFileSync(join(LIBRARIES, file), 'utf8').split(/\r?\n/);
  const text = lines.slice(0, lines.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n');
  if (!/copyright/i.test(text)) throw new Error(`${LIBRARIES}/${file} has no licence notice at the top`);
  const [head, ...rest] = text.split('\n\n');
  return { head, text: rest.join('\n\n') };
}

const packageOf = (id) => /^.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id)?.[0];

function entry(dir) {
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$|-)/i.test(f));
  const author = typeof p.author === 'string' ? p.author : p.author?.name;
  const source = (typeof p.repository === 'string' ? p.repository : p.repository?.url ?? p.homepage ?? '').replace(/^git\+|\.git$/g, '');
  const text = file ? readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim() : `Licence: ${p.license}${author ? ` · ${author}` : ''}`;
  return { name: p.name, head: `${p.name} ${p.version} · ${p.license}${source ? `\n${source}` : ''}`, text };
}

export const licenses = () => ({
  name: 'licenses',
  apply: 'build',
  generateBundle(_options, bundle) {
    const dirs = new Set(FILES_FROM.map((p) => join('node_modules', p)).filter(existsSync).map((d) => join(process.cwd(), d)));
    for (const c of Object.values(bundle)) {
      for (const id of c.moduleIds ?? Object.keys(c.modules ?? {})) {
        const dir = packageOf(id.replace(/^\0/, '').replaceAll('/', process.platform === 'win32' ? '\\' : '/'));
        if (dir) dirs.add(dir);
      }
    }
    const rank = (e) => (FIRST.includes(e.name) ? 0 : 1);
    const list = [...dirs].map(entry).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    const line = '='.repeat(78);
    const source = [
      'MakerShop uses these open-source packages. Thank you to the people who made them.',
      'The drawings of many parts in the simulator are from wokwi-elements by Uri Shaked.',
      '',
      ...[...list, ...readdirSync(LIBRARIES).map(notice)].flatMap((e) => [line, e.head, line, '', e.text, '', '']),
    ].join('\n');
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source });
  },
});
