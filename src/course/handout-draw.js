// The handout diagrams, drawn as SVG text. Used by the printed handouts (scripts/make-handout.mjs)
// and by the lesson notes on the website (src/lms/notes.js), so both show the same pictures.
// The diagrams are described as data in the lessons; see scripts/handout-lessons.mjs.

const TONES = { soft: ['#f3faf9', '#1d2b33'], dark: ['#0f3d44', '#fff'], warm: ['#fff1d6', '#1d2b33'], grey: ['#e8eef0', '#1d2b33'] };
const tip = '<defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="#0f6b6a"/></marker></defs>';
const line = (d) => `<path d="${d}" fill="none" stroke="#0f6b6a" stroke-width="2.5" marker-end="url(#tip)"/>`;
const label = (x, y, t, size = 10.5) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" fill="#0f6b6a" font-weight="600">${t}</text>`;
const block = (x, y, w, h, [title, sub, tone], size = 13) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${TONES[tone][0]}" stroke="#0f6b6a" stroke-width="1.5"/>
  <text x="${x + w / 2}" y="${y + (sub ? h / 2 - 3 : h / 2 + 4.5)}" text-anchor="middle" font-size="${size}" font-weight="700" fill="${TONES[tone][1]}">${title}</text>
  ${sub ? `<text x="${x + w / 2}" y="${y + h / 2 + 14}" text-anchor="middle" font-size="${size - 2.5}" fill="${TONES[tone][1]}">${sub}</text>` : ''}`;
const svg = (w, h, inner) => `<svg viewBox="0 0 ${w} ${h}" width="100%">${tip}${inner}</svg>`;

/** `width` is the drawing's own width: 680 across the page, 300 inside a card. */
function drawOne(d, width) {
  if (d === 'breadboard') {
    const holes = [0, 1, 2, 3, 4, 5].map((c) => `${c === 2 ? '<rect x="64" y="10" width="20" height="100" rx="10" fill="#ffd36b"/>' : ''}${[0, 1, 2, 3, 4].map((r) => `<circle cx="${30 + c * 22}" cy="${20 + r * 20}" r="4.5" fill="#33404a"/>`).join('')}`).join('');
    return svg(300, 122, `<rect x="8" y="4" width="144" height="112" rx="8" fill="#f1efe8" stroke="#c9c5b8"/>${holes}<path d="M84 70 H168" stroke="#b7791f" stroke-width="1.5"/>
      <text x="174" y="56" font-size="12" fill="#1d2b33">These 5 holes</text><text x="174" y="72" font-size="12" fill="#1d2b33">are joined</text>`);
  }
  if (d === 'led') {
    return svg(300, 122, `<path d="M60 58 V30 a24 24 0 0 1 48 0 V58 Z" fill="#e5484d"/><rect x="54" y="56" width="60" height="8" rx="2" fill="#b8353a"/>
      <path d="M72 64 V116 M96 64 V94" stroke="#8a949b" stroke-width="4"/><path d="M72 108 H150 M96 90 H150" stroke="#b7791f" stroke-width="1.5"/>
      <text x="156" y="94" font-size="12" fill="#1d2b33">Short leg (−): to GND</text><text x="156" y="112" font-size="12" fill="#1d2b33">Long leg (+): to the pin</text>`);
  }
  if (d.chain) {
    const n = d.chain.length, small = width < 500;
    const gap = d.plain ? 10 : small ? 26 : n > 3 ? 46 : 112;
    const w = (width - 4 - gap * (n - 1)) / n, h = small ? 52 : d.chain.some((b) => b[1]) ? 60 : 40;
    const y = small ? 35 : 22;
    return svg(width, small ? 122 : h + 30, d.chain.map((b, i) => {
      const x = 2 + i * (w + gap);
      const join = i < n - 1 && !d.plain ? line(`M${x + w + 4} ${y + h / 2} H${x + w + gap - 4}`) + (d.labels?.[i] ? label(x + w + gap / 2, y + h / 2 - 8, d.labels[i]) : '') : '';
      return block(x, y, w, h, b, small ? 13 : n > 3 ? 12.5 : 13) + join;
    }).join(''));
  }
  if (d.flow) {
    const n = d.flow.length, gap = 28, w = (676 - gap * (n - 1)) / n;
    const at = (i) => 2 + i * (w + gap);
    return svg(width, 148, d.flow.map((b, i) => block(at(i), 24, w, 52, b) + (i < n - 1 ? line(`M${at(i) + w + 2} 50 H${at(i + 1) - 3}`) : '')).join('')
      + line(`M${at(n - 1) + w / 2} 80 V116 H${at(d.back) + w / 2} V82`) + label((at(n - 1) + at(d.back) + w) / 2, 134, d.note) + label(2 + w / 2, 14, 'START'));
  }
  if (d.bar) {
    const total = d.bar.reduce((s, b) => s + b[1], 0);
    let x = 2;
    return svg(300, 122, d.bar.map(([t, size, colour]) => {
      const w = (size / total) * 296, out = `<rect x="${x}" y="44" width="${w - 2}" height="34" rx="6" fill="${colour}"/><text x="${x + w / 2 - 1}" y="${w < 60 ? 96 : 66}" text-anchor="middle" font-size="12" font-weight="700" fill="${w < 60 ? '#1d2b33' : '#fff'}">${t}</text>`;
      x += w;
      return out;
    }).join('') + label(150, 30, d.axis ?? 'time →', 11));
  }
  if (d.cells) {
    const left = (300 - d.cells.length * 59) / 2;
    return svg(300, 122, d.cells.map(([top, bottom], i) => `${label(left + 29 + i * 59, 36, top, 12)}<rect x="${left + 2 + i * 59}" y="44" width="54" height="44" rx="6" fill="#fff1d6" stroke="#0f6b6a" stroke-width="1.5"/>
      <text x="${left + 29 + i * 59}" y="72" text-anchor="middle" font-size="17" font-weight="700" fill="#1d2b33">${bottom}</text>`).join('') + label(150, 108, d.name ?? 'ledPins', 12));
  }
  if (d.waves) {
    const rows = d.waves.length;
    return svg(300, 122, d.waves.map(([t, cycles], i) => {
      const y = rows === 1 ? 80 : 48 + i * 60, step = 280 / cycles;
      let path = `M10 ${y}`;
      for (let c = 0; c < cycles; c++) path += ` h${step / 2} v-28 h${step / 2} v28`;
      return `<path d="${path}" fill="none" stroke="#e8890c" stroke-width="3"/>${label(150, y - 36, t, 12)}`;
    }).join(''));
  }
  throw new Error('unknown diagram');
}

let made = 0;
/** One diagram as SVG text. Each gets its own arrow-head id, so many can share one page. */
export function draw(d, width) {
  const id = `tip${++made}`;
  return drawOne(d, width).replace('id="tip"', `id="${id}"`).replaceAll('url(#tip)', `url(#${id})`);
}
