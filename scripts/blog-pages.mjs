// The blog. Each post is blog/<address>/index.html: the details in a comment at the top, then the text.
// This puts the header, footer and the parts search engines read around it, makes the list at /blog/,
// and writes sitemap.xml. A post with "status: draft" opens on this computer only; the built site leaves it out.
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const SITE = 'https://makershop.in';
const POST = /^\/?blog\/([\w-]+)\/(index\.html)?$/;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function readPost(slug) {
  const [, head, body] = readFileSync(`blog/${slug}/index.html`, 'utf8').match(/^<!--\r?\n([\s\S]*?)\r?\n-->\s*([\s\S]*)$/) ?? [];
  if (!head) throw new Error(`blog/${slug}: the details at the top are missing`);
  const post = Object.fromEntries(head.split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const needed = ['title', 'heading', 'description', 'picture', 'alt', 'lesson', 'status', ...(post.status === 'live' ? ['author', 'date'] : [])];
  for (const key of needed) if (!post[key]) throw new Error(`blog/${slug}: "${key}" is empty`);
  if (!['live', 'draft'].includes(post.status)) throw new Error(`blog/${slug}: status must be live or draft`);
  return { slug, body, ...post };
}
const readPosts = () =>
  readdirSync('blog', { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`blog/${d.name}/index.html`))
    .map((d) => readPost(d.name))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
const livePosts = () => readPosts().filter((p) => p.status === 'live');

const page = ({ title, description, path, picture = '/brand/share.jpg', type = 'website', data, body }) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(title)} · MakerShop</title>
    <meta name="description" content="${esc(description)}" />
    <meta name="theme-color" content="#0B3B40" />
    <link rel="canonical" href="${SITE}${path}" />
    <meta property="og:type" content="${type}" />
    <meta property="og:site_name" content="MakerShop" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${SITE}${path}" />
    <meta property="og:image" content="${SITE}${picture}" />
    <meta name="twitter:card" content="summary_large_image" />
    ${data ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c')}</script>` : ''}
    <link rel="icon" href="/brand/mark.svg" />
    <link rel="stylesheet" href="/src/lms/lms.css" />
    <link rel="stylesheet" href="/src/lms/home.css" />
    <link rel="stylesheet" href="/src/lms/blog.css" />
  </head>
  <body class="landing">
    <header class="top">
      <a class="brand" href="/"><img src="/brand/mark.svg" alt="" width="40" height="40" /><span><b>MakerShop</b><small>Electronics you can build</small></span></a>
      <nav class="pill"><a href="/course.html">Arduino course</a><a href="/?practice">Simulator</a></nav>
      <span class="who"><a class="btn accent" href="/course.html">View course</a></span>
    </header>
    ${body}
    <footer class="site-foot"></footer>
    <script type="module" src="/src/lms/footer.js"></script>
  </body>
</html>
`;

const niceDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const byline = (p) => (p.status === 'draft' ? '<span class="draft">Draft, not online</span>' : `By ${esc(p.author)} · <time datetime="${p.date}">${niceDate(p.date)}</time>`);

const postPage = (p) =>
  page({
    title: p.title,
    description: p.description,
    path: `/blog/${p.slug}/`,
    picture: p.picture,
    type: 'article',
    data: {
      '@type': 'BlogPosting',
      headline: p.title,
      description: p.description,
      image: SITE + p.picture,
      inLanguage: 'ml',
      mainEntityOfPage: `${SITE}/blog/${p.slug}/`,
      ...(p.status === 'live' && { datePublished: p.date, dateModified: p.updated || p.date, author: { '@type': p.author === 'MakerShop' ? 'Organization' : 'Person', name: p.author } }),
      publisher: { '@type': 'Organization', name: 'MakerShop', url: SITE },
    },
    body: `<main class="post">
      <p class="crumbs"><a href="/">Home</a> › <a href="/blog/">Blog</a></p>
      <article lang="ml">
        <h1>${esc(p.heading)}</h1>
        <p class="by" lang="en">${byline(p)}</p>
        <img class="lead-pic" src="${p.picture}" alt="${esc(p.alt)}" />
        ${p.body}
      </article>
      <aside class="next">
        <h2 lang="ml">ഇനി നിങ്ങൾ തന്നെ ചെയ്തു നോക്കൂ</h2>
        <p lang="ml">Board വാങ്ങാതെ തന്നെ, ബ്രൗസറിലെ simulator-ൽ ഈ circuit ഉണ്ടാക്കി code പ്രവർത്തിപ്പിക്കാം. Google account ഉപയോഗിച്ച് sign in ചെയ്യണം.</p>
        <p><a class="btn accent" href="/learn.html#/${p.lesson}">Open this lesson →</a> <a class="btn ghost" href="/course.html">See the full course</a></p>
      </aside>
    </main>`,
  });

const listPage = (posts) =>
  page({
    title: 'Arduino and electronics blog in Malayalam',
    description: 'Arduino, sensors and electronics projects explained in simple Malayalam, with circuits and code you can try in your browser.',
    path: '/blog/',
    body: `<main class="posts">
      <h1 class="big">Arduino and electronics, <em>in Malayalam</em></h1>
      <p class="lead mid" lang="ml">Circuit-ഉം code-ഉം സഹിതം, ലളിതമായ മലയാളത്തിൽ.</p>
      <div class="post-list">${posts
        .map((p) => `<a class="post-card" href="/blog/${p.slug}/"><img src="${p.picture}" alt="" loading="lazy" /><span class="by">${byline(p)}</span><h2 lang="ml">${esc(p.heading)}</h2><p>${esc(p.title)}</p></a>`)
        .join('')}</div>
    </main>`,
  });

/** The pages to build: the list and every live post, or nothing until there is one. */
export const blogInputs = () => {
  const live = livePosts();
  return live.length ? Object.fromEntries([['blog', 'blog/index.html'], ...live.map((p) => [`blog-${p.slug}`, `blog/${p.slug}/index.html`])]) : {};
};

export const blog = () => {
  let dev = false;
  return {
    name: 'blog',
    config(_, { command, isPreview }) {
      dev = command === 'serve' && !isPreview;
      return { define: { __BLOG__: JSON.stringify(dev || livePosts().length > 0) } };
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        const slug = path.match(POST)?.[1];
        if (slug) {
          const p = readPost(slug);
          // On the built site, a link to a post that is still a draft becomes plain text.
          const online = new Set(livePosts().map((x) => x.slug));
          if (!dev) p.body = p.body.replace(/<a href="\/blog\/([\w-]+)\/">([\s\S]*?)<\/a>/g, (link, to, text) => (online.has(to) ? link : text));
          return postPage(p);
        }
        if (/^\/?blog\/(index\.html)?$/.test(path)) return listPage(dev ? readPosts() : livePosts());
        return html;
      },
    },
    generateBundle() {
      const live = livePosts();
      const urls = [['/'], ['/ml/'], ['/course.html'], ['/ml/course.html'], ...(live.length ? [['/blog/']] : []), ...live.map((p) => [`/blog/${p.slug}/`, p.updated || p.date])];
      const source = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `  <url><loc>${SITE}${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source });
    },
  };
};
