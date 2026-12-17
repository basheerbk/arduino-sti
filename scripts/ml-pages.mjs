// The Malayalam pages: /ml/ (home) and /ml/course.html, made from the English pages.
// In home.html and course.html, an element with data-ml="…" carries its Malayalam; ml/index.html and
// ml/course.html are only placeholders. Headings and technical words stay in English, as on the blog.
//   data-ml="…"      the Malayalam that replaces the element's inside
//   data-en-only     left out of the Malayalam page
//   data-lang        the language switch's links: kept as they are, marked with aria-current
// The English pages lose these attributes, so both are plain HTML when served.
import { readFileSync } from 'node:fs';

const SITE = 'https://makershop.in';
/** Each Malayalam page: its English source and what search engines and link previews read. */
export const ML_PAGES = {
  'ml/index.html': {
    from: 'home.html',
    path: '/ml/',
    title: 'Arduino-ഉം Electronics-ഉം മലയാളത്തിൽ പഠിക്കാം · MakerShop',
    description: 'Arduino-ഉം electronics-ഉം മലയാളത്തിൽ ചെയ്തുനോക്കി പഠിക്കാം. ഏതു പ്രായക്കാർക്കും തുടക്കം മുതൽ, browser-ൽ പ്രവർത്തിക്കുന്ന circuit simulator-ഓടു കൂടി.',
  },
  'ml/course.html': {
    from: 'course.html',
    path: '/ml/course.html',
    title: 'തുടക്കക്കാർക്കുള്ള Arduino Course, മലയാളത്തിൽ · MakerShop',
    description: 'Arduino മലയാളത്തിൽ ആദ്യം മുതൽ പഠിക്കാം: circuit, sensor, display, motor, code. 31 lessons, 14 projects, ഒപ്പം browser-ൽ ഒരു simulator-ഉം.',
  },
};

const unquote = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Where the element opened at `from` (a <tag …>) closes: the index of its "</tag>". */
function closing(html, from, tag) {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = html.indexOf('>', from) + 1;
  let depth = 1;
  for (let m; (m = re.exec(html)); ) {
    depth += m[1] ? -1 : 1;
    if (!depth) return m.index;
  }
  throw new Error(`<${tag}> at ${from} is never closed`);
}

/** Puts every data-ml text in place (Malayalam) or only drops the attribute (English). */
function swap(html, ml) {
  const open = /<(\w+)\b([^>]*?)\sdata-ml="([^"]*)"([^>]*)>/g;
  let out = '';
  let at = 0;
  for (let m; (m = open.exec(html)); ) {
    const [tag, name, before, text, after] = m;
    const end = closing(html, m.index, name);
    out += html.slice(at, m.index) + `<${name}${before}${after}>` + (ml ? unquote(text) : html.slice(m.index + tag.length, end));
    at = end;
    open.lastIndex = end;
  }
  return out + html.slice(at);
}

/** Drops the elements marked data-en-only (Malayalam), or only the mark (English). */
function enOnly(html, ml) {
  const re = /<(\w+)\b[^>]*\sdata-en-only\b[^>]*>/;
  for (let m; (m = re.exec(html)); ) {
    if (!ml) {
      html = html.slice(0, m.index) + m[0].replace(/\sdata-en-only\b/, '') + html.slice(m.index + m[0].length);
      continue;
    }
    const end = closing(html, m.index, m[1]);
    html = html.slice(0, m.index) + html.slice(end + m[1].length + 3).replace(/^[ \t]*\r?\n/, '');
  }
  return html;
}

/** The English page as served: the same words, without the Malayalam attributes. */
export const english = (html) => enOnly(swap(html, false), false);

/** The Malayalam page made from an English one. */
export function malayalam(html, page) {
  let out = enOnly(swap(html, true), true);
  out = out.replace('<html lang="en">', '<html lang="ml">');
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${page.title}</title>`);
  out = out.replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*"/g, `$1${esc(page.description)}"`);
  out = out.replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(page.title)}"`);
  out = out.replace(/(<link rel="canonical" href=")[^"]*"/, `$1${SITE}${page.path}"`);
  out = out.replace(/(<meta property="og:url" content=")[^"]*"/, `$1${SITE}${page.path}"`);
  out = out.replace(/<meta property="og:locale" content="[^"]*"/, '<meta property="og:locale" content="ml_IN"');
  // Links to the home and course pages stay in Malayalam; the language switch keeps its own.
  out = out.replace(/<a\b[^>]*>/g, (a) => (a.includes('data-lang') ? a : a.replace(/href="\/(#[^"]*)?"/, 'href="/ml/$1"').replace(/href="\/course\.html(#[^"]*)?"/, 'href="/ml/course.html$1"')));
  return out;
}

/** The language switch says which page this is. */
const mark = (html, lang) => html.replace(/<a\b([^>]*)\sdata-lang="(\w+)"([^>]*)>/g, (_, a, l, b) => `<a${a} data-lang="${l}"${l === lang ? ' aria-current="page"' : ''}${b}>`);

export const mlInputs = () => Object.fromEntries(Object.keys(ML_PAGES).map((f) => [f.replace(/\//g, '-').replace('.html', ''), f]));

export const mlPages = () => ({
  name: 'ml-pages',
  transformIndexHtml: {
    order: 'pre',
    handler(html, { path }) {
      const file = path.replace(/^\//, '').replace(/\/$/, '/index.html');
      if (ML_PAGES[file]) return mark(malayalam(readFileSync(ML_PAGES[file].from, 'utf8'), ML_PAGES[file]), 'ml');
      if (Object.values(ML_PAGES).some((p) => p.from === file)) return mark(english(html), 'en');
      return html;
    },
  },
});
