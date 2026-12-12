// Draws one slide. Plain slides are { title, points } or { img }; illustrated ones (decks.js)
// have a `kind`. Every size is in em, and 1em is 1% of the slide's width (slides.css), so a
// slide looks the same in the lesson panel, full screen and beside the camera.
import { h } from '../ui/dialogs.js';
import { ART, pattern } from './slide-art.js';
import './slides.css';

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const picture = (p) => (p.img ? `<img src="${p.img}" alt="">` : p.code ? `<code>${esc(p.code)}</code>` : ART[p.art]());
const TRACES = `<svg class="sl-traces" viewBox="0 0 220 120" fill="none" stroke="#14b8b0" stroke-width="2"><path d="M220 20 H150 L130 40 H80 M220 52 H170 L150 72 H110 M220 92 H140 L120 72 M220 112 H185 L170 100"/>${[[80, 40], [110, 72], [120, 72], [170, 100]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#0f3d44"/>`).join('')}</svg>`;
const ARROW = '<svg viewBox="0 0 100 24"><path d="M2 12 H86" stroke="#0f6b6a" stroke-width="5"/><path d="M80 1 L99 12 L80 23 Z" fill="#0f6b6a"/></svg>';
const SHORT_ARROW = '<svg viewBox="0 0 48 24"><path d="M2 12 H34" stroke="#0f6b6a" stroke-width="5"/><path d="M28 1 L47 12 L28 23 Z" fill="#0f6b6a"/></svg>';
const foot = (s) => (s.foot ? `<p class="sl-foot">${s.foot}</p>` : '');
const named = (p) => `<b>${p.name}</b>${p.sub ? `<span>${p.sub}</span>` : ''}`;
const numbered = (texts) => `<ol>${texts.map((t, i) => `<li><i>${i + 1}</i><span>${t}</span></li>`).join('')}</ol>`;

const KINDS = {
  /** { kicker, title, lead, art } */
  cover: (s) => `${TRACES}<div class="sl-cover-text"><small>${s.kicker}</small><h2>${s.title}</h2><p>${s.lead}</p></div><div class="sl-cover-art">${picture(s)}</div>`,

  /** { cards: [{ art | img | code, name, sub, wide }], numbered, foot } */
  cards: (s) => {
    const card = (c, i) => `<figure><div class="sl-pic">${picture(c)}</div><figcaption>${s.numbered ? `<i>${i + 1}</i>` : ''}${named(c)}</figcaption></figure>`;
    return `<div class="sl-cards n${s.cards.length}${s.numbered ? ' asked' : ''}" style="grid-template-columns:${s.cards.map((c) => `minmax(0, ${c.wide ? 1.45 : 1}fr)`).join(' ')}">${s.cards.map(card).join('')}</div>${foot(s)}`;
  },

  /** Blocks joined by arrows: { blocks: [{ art | img, name, sub, tone }], labels } */
  chain: (s) => {
    const arrow = (i) => `<div class="sl-arrow">${s.labels ? `<span>${s.labels[i]}</span>${ARROW}` : SHORT_ARROW}</div>`;
    const block = (b) => `<figure><div class="sl-pic">${picture(b)}</div><figcaption class="tone-${b.tone ?? 'soft'}">${named(b)}</figcaption></figure>`;
    return `<div class="sl-chain n${s.blocks.length}">${s.blocks.map((b, i) => (i ? arrow(i - 1) : '') + block(b)).join('')}</div>${foot(s)}`;
  },

  /** One large drawing: { art } */
  figure: (s) => `<div class="sl-figure">${picture(s)}</div>${foot(s)}`,

  /** { sides: [{ good, art, name, text }] } */
  compare: (s) => `<div class="sl-compare">${s.sides.map((c) => `<figure class="${c.good ? 'good' : 'bad'}"><figcaption><i>${c.good ? '✓' : '✕'}</i><b>${c.name}</b></figcaption><div class="sl-pic">${picture(c)}</div><p>${c.text}</p></figure>`).join('')}</div>${foot(s)}`,

  /** { img, size: [w, h], show: how much of its height to show, steps: [{ at: [x, y], text }], foot } */
  build: (s) => {
    const badge = ({ at }, i) => `<i style="left:${(at[0] / s.size[0]) * 100}%;top:${(at[1] / s.show) * 100}%">${i + 1}</i>`;
    return `<div class="sl-build"><div class="sl-shot" style="aspect-ratio:${s.size[0]} / ${s.show}"><img src="${s.img}" alt="">${s.steps.map(badge).join('')}</div><div>${numbered(s.steps.map((p) => p.text))}${foot(s)}</div></div>`;
  },

  /** The program as five blocks, looping back: { steps: [{ name, sub, tone, on }], back, note, art } */
  flow: (s) => {
    const w = 160, gap = 32, last = s.steps.length - 1;
    const centre = (i) => i * (w + gap) + w / 2;
    const step = (p) => `<div class="sl-step tone-${p.tone ?? 'soft'}${p.on ? ` now-${p.on}` : ''}">${named(p)}</div>`;
    return `<div class="sl-flow"><div class="sl-flow-art">${ART[s.art]()}</div>
      <div class="sl-flow-row" style="grid-template-columns:${w}fr repeat(${last}, ${gap}fr ${w}fr)">${s.steps.map((p, i) => (i ? `<div class="sl-arrow">${SHORT_ARROW}</div>` : '') + step(p)).join('')}</div>
      <svg viewBox="0 0 ${centre(last) + w / 2} 84"><path d="M${centre(last)} 4 V46 H${centre(s.back)} V16" fill="none" stroke="#0f6b6a" stroke-width="4"/><path d="M${centre(s.back) - 9} 18 L${centre(s.back)} 2 L${centre(s.back) + 9} 18 Z" fill="#0f6b6a"/><text x="${(centre(last) + centre(s.back)) / 2}" y="76" text-anchor="middle" font-size="21" font-weight="600" fill="#0f6b6a">${s.note}</text></svg></div>`;
  },

  /** { code, notes: [{ line, text }] }: numbers beside the lines match the notes. */
  code: (s) => {
    const row = (l, i) => {
      const n = s.notes.findIndex((x) => x.line === i + 1);
      return `<span class="${n < 0 ? '' : 'noted'}"><i>${n < 0 ? '' : n + 1}</i>${esc(l) || ' '}</span>`;
    };
    return `<div class="sl-code"><pre>${s.code.split('\n').map(row).join('')}</pre>${numbered(s.notes.map((x) => x.text))}</div>`;
  },

  /** { levels: [{ name, text, rows }] }: rows show when each light is on. */
  levels: (s) => `<div class="sl-levels">${s.levels.map((l, i) => `<div class="l${i + 1}"><b>${l.name}</b><p>${l.text}</p><div>${pattern(l.rows)}<span>time →</span></div></div>`).join('')}</div>`,
};

export function slideView(slide) {
  const box = h('div', 'slide');
  if (slide.kind) {
    const page = h('div', `sl sl-is-${slide.kind}`);
    page.innerHTML = `${slide.kind === 'cover' ? '' : `<h2>${slide.title}</h2>`}${KINDS[slide.kind](slide)}`;
    box.append(page);
  } else if (slide.img) {
    const img = h('img');
    img.src = slide.img;
    img.alt = '';
    box.append(img);
  } else {
    box.append(h('div', 'slide-text', h('h2', null, slide.title), h('ul', null, ...(slide.points ?? []).map((p) => h('li', null, p)))));
  }
  return box;
}
