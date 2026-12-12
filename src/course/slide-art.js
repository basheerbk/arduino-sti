// Drawings for the slides, as SVG text. Anything marked class="blink" goes on and off once
// every two seconds, like the LED in class 2 (see slides.css).
import { svg, text, glow, INK, TEAL } from './svg-kit.js';

// Off, on, rim.
const LEDS = { red: ['#c9343a', '#ff6a5f', '#9f262c'], green: ['#2c8f5d', '#3ddc84', '#1f6b45'], yellow: ['#d9a514', '#ffd84a', '#a87d08'], white: ['#e9eef0', '#fff6cf', '#b9c4c9'] };

/**
 * An LED, 120 × 220, its legs at x = 44 (short) and x = 76 (long), ending at y = `legs`.
 * `lit` blinks, `on` stays on.
 */
export const led = ({ colour = 'red', lit = false, on = false, burnt = false, legs = [176, 214] } = {}) => `
  ${lit ? '<g class="blink"><circle cx="60" cy="62" r="92" fill="#ff5a4f" opacity=".13"/><circle cx="60" cy="62" r="66" fill="#ff5a4f" opacity=".22"/></g>' : ''}
  ${on ? `<circle cx="60" cy="62" r="92" fill="${LEDS[colour][1]}" opacity=".18"/><circle cx="60" cy="62" r="66" fill="${LEDS[colour][1]}" opacity=".32"/>` : ''}
  <path d="M44 112 V${legs[0]} M76 112 V${legs[1]}" stroke="#98a3aa" stroke-width="7" stroke-linecap="round"/>
  <path d="M22 104 V52 a38 38 0 0 1 76 0 V104 Z" fill="${burnt ? '#4b4f53' : LEDS[colour][on ? 1 : 0]}"/>
  ${lit ? '<path class="blink" d="M22 104 V52 a38 38 0 0 1 76 0 V104 Z" fill="#ff6a5f"/>' : ''}
  <path d="M34 96 V54 a26 26 0 0 1 14 -24" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".45"/>
  <rect x="14" y="100" width="92" height="15" rx="4" fill="${burnt ? '#33373a' : LEDS[colour][2]}"/>
  ${burnt ? '<path d="M46 6 q-12 -14 2 -26 q12 -12 0 -24 M74 4 q-12 -12 2 -24 q12 -12 2 -22" fill="none" stroke="#8d969b" stroke-width="6" stroke-linecap="round" opacity=".7"/><path d="M50 44 L64 58 L52 70 L68 88" fill="none" stroke="#111" stroke-width="4"/>' : ''}`;

const resistor = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-20 0 H180" stroke="#98a3aa" stroke-width="7"/><rect x="22" y="-24" width="116" height="48" rx="20" fill="#dcbf98"/>
  <rect x="44" y="-24" width="11" height="48" fill="#f08c00"/><rect x="64" y="-24" width="11" height="48" fill="#f08c00"/><rect x="84" y="-24" width="11" height="48" fill="#7a3e12"/><rect x="112" y="-24" width="11" height="48" fill="#d8b23a"/></g>`;

const arrows = (xs, y, colour, big) => xs.map((x) => (big ? `<path d="M${x} ${y - 18} l26 18 l-26 18 Z" fill="${colour}"/>` : `<path d="M${x} ${y - 12} l18 12 l-18 12 Z" fill="${colour}"/>`)).join('');
const ends = text(52, 296, 'Pin 13', { size: 25, weight: 700, anchor: 'start' }) + text(580, 296, 'GND', { size: 25, weight: 700, anchor: 'end' });

export const ART = {
  led: () => svg(120, 224, led()),
  ledLit: () => `<svg viewBox="-34 -34 188 258" aria-hidden="true">${led({ lit: true })}</svg>`,
  /** Turned round, for drawings with the pin on the left: the long leg faces the pin. */
  ledFromPin: () => `<svg viewBox="-34 -34 188 258" aria-hidden="true"><g transform="translate(120 0) scale(-1 1)">${led({ lit: true })}</g></svg>`,

  // ---- where you have seen it ----
  charger: () => svg(300, 220, `
    <path d="M92 120 V182 q0 24 26 24 H182 q24 0 24 -24 V160" fill="none" stroke="#9fb0b7" stroke-width="7"/>
    <rect x="194" y="148" width="24" height="22" rx="4" fill="#c3ced2"/>
    <path d="M34 78 H54 M34 108 H54" stroke="#8d969b" stroke-width="8" stroke-linecap="round"/>
    <rect x="52" y="52" width="80" height="84" rx="13" fill="#fff" stroke="#9fb0b7" stroke-width="4"/>${glow(92, 94, 7, '#22b573')}
    <rect x="162" y="8" width="88" height="144" rx="14" fill="${INK}"/><rect x="170" y="20" width="72" height="116" rx="6" fill="#dff3f1"/>
    <rect x="184" y="64" width="40" height="24" rx="5" fill="none" stroke="${TEAL}" stroke-width="4"/><rect x="226" y="71" width="5" height="10" fill="${TEAL}"/><rect x="189" y="69" width="20" height="14" fill="#22b573"/>`),
  vehicle: () => svg(300, 220, `
    <path d="M14 150 q0 -32 34 -36 l34 -8 q26 -44 62 -46 h52 q32 0 54 44 q36 6 36 36 v16 q0 8 -8 8 h-256 q-8 0 -8 -8 Z" fill="#2f7fb5"/>
    <path d="M98 104 q20 -30 48 -30 h8 v32 h-58 Z M166 74 h28 q20 0 38 32 h-66 Z" fill="#dff0f8"/>
    <circle cx="74" cy="164" r="27" fill="#22303a"/><circle cx="74" cy="164" r="11" fill="#c3ced2"/><circle cx="224" cy="164" r="27" fill="#22303a"/><circle cx="224" cy="164" r="11" fill="#c3ced2"/>
    <rect x="16" y="126" width="16" height="13" rx="4" fill="#8a5a10"/><rect x="269" y="126" width="16" height="13" rx="4" fill="#8a5a10"/>
    ${glow(24, 132, 8, '#ffae1a')}${glow(277, 132, 8, '#ffae1a')}<path d="M0 193 H300" stroke="#c3ced2" stroke-width="4"/>`),
  router: () => svg(300, 220, `
    <path d="M70 118 V34 M230 118 V34" stroke="#33404a" stroke-width="10" stroke-linecap="round"/>
    <path d="M112 56 q38 -34 76 0 M126 74 q24 -20 48 0" fill="none" stroke="#14b8b0" stroke-width="8" stroke-linecap="round"/><circle cx="150" cy="92" r="7" fill="#14b8b0"/>
    <rect x="30" y="116" width="240" height="66" rx="14" fill="#22303a"/><rect x="48" y="182" width="36" height="9" rx="3" fill="#33404a"/><rect x="216" y="182" width="36" height="9" rx="3" fill="#33404a"/>
    <circle cx="80" cy="150" r="8" fill="#22b573"/><circle cx="126" cy="150" r="8" fill="#22b573"/><circle cx="172" cy="150" r="8" fill="#22b573"/><circle cx="218" cy="150" r="8" fill="#14594a"/>${glow(218, 150, 8, '#3df0a0')}`),

  // ---- parts without a picture of their own ----
  breadboardPart: () => svg(160, 120, `<rect x="4" y="4" width="152" height="112" rx="10" fill="#f1efe8" stroke="#c9c5b8" stroke-width="2.5"/><path d="M14 17 H146" stroke="#d63a3a" stroke-width="2"/><path d="M14 103 H146" stroke="#2b62c9" stroke-width="2"/><rect x="5" y="56" width="150" height="8" fill="#dedbd0"/>
    ${[...Array(9).keys()].flatMap((c) => [28, 38, 48, 72, 82, 92].map((y) => `<rect x="${21 + c * 14}" y="${y - 3}" width="6" height="6" rx="1" fill="#33404a"/>`)).join('')}`),
  wires: () => svg(160, 120, ['#f08c00', '#22303a', '#22303a'].map((c, i) => `<g transform="translate(0 ${i * 32})"><path d="M26 30 C62 2 98 54 134 26" fill="none" stroke="${c}" stroke-width="7"/><path d="M8 34 L26 30 M134 26 L152 22" stroke="#98a3aa" stroke-width="4" stroke-linecap="round"/></g>`).join('')),
  twoWires: () => svg(160, 90, ['#f08c00', '#22303a'].map((c, i) => `<g transform="translate(0 ${i * 32})"><path d="M26 30 C62 2 98 54 134 26" fill="none" stroke="${c}" stroke-width="7"/><path d="M8 34 L26 30 M134 26 L152 22" stroke="#98a3aa" stroke-width="4" stroke-linecap="round"/></g>`).join('')),
  laptop: () => svg(240, 170, `<rect x="36" y="8" width="168" height="114" rx="10" fill="#22303a"/><rect x="46" y="18" width="148" height="94" rx="4" fill="#10242a"/>
    ${[['#14b8b0', 58, 40], ['#e6f4f3', 70, 74], ['#ffb84d', 70, 92], ['#e6f4f3', 70, 60], ['#14b8b0', 58, 22]].map(([c, x, w], i) => `<rect x="${x}" y="${30 + i * 15}" width="${w}" height="6" rx="3" fill="${c}"/>`).join('')}
    <path d="M14 128 H226 L238 150 q2 8 -6 8 H8 q-8 0 -6 -8 Z" fill="#c3ced2"/><rect x="94" y="132" width="52" height="8" rx="3" fill="#9fb0b7"/>`),
  pin: () => svg(160, 130, `<rect x="4" y="44" width="152" height="44" rx="5" fill="#22303a"/>${[0, 1, 2, 3].map((i) => `<rect x="${16 + i * 35}" y="55" width="23" height="23" rx="3" fill="${i === 1 ? '#f08c00' : '#3d4d57'}"/>`).join('')}
    ${['GND', '13', '12', '~11'].map((t, i) => text(27.5 + i * 35, 112, t, { size: 15, fill: i === 1 ? '#c26f00' : '#5c6b73', weight: 700 })).join('')}<path d="M62.5 66 V8" stroke="#f08c00" stroke-width="8" stroke-linecap="round"/>`),
  ground: () => svg(160, 130, `<path d="M80 14 V56 M30 58 H130 M48 78 H112 M65 98 H95" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>`),

  // ---- explaining pictures ----
  breadboard: () => {
    const cols = [...Array(14).keys()];
    const x = (c) => 70 + c * 38;
    const hole = (cx, cy, on) => `<rect x="${cx - 7}" y="${cy - 7}" width="14" height="14" rx="2.5" fill="${on ? '#8a5200' : '#33404a'}"/>`;
    const rail = (y) => cols.filter((c) => c % 6 !== 5).map((c) => hole(x(c), y)).join('');
    const note = (y, title, sub) => text(672, y, title, { size: 28, anchor: 'start', weight: 700 }) + text(672, y + 32, sub, { size: 23, anchor: 'start', weight: 400 });
    return svg(960, 540, `
      <rect x="14" y="8" width="602" height="522" rx="16" fill="#f1efe8" stroke="#c9c5b8" stroke-width="3"/>
      <rect x="46" y="36" width="544" height="30" rx="12" fill="#ffd0ca"/><rect x="46" y="74" width="544" height="30" rx="12" fill="#cfdffb"/>
      ${rail(51)}${rail(89)}${text(31, 58, '+', { size: 22, fill: '#d63a3a', weight: 700 })}${text(31, 95, '−', { size: 22, fill: '#2b62c9', weight: 700 })}
      <rect x="${x(4) - 16}" y="130" width="32" height="156" rx="14" fill="#ffd36b"/><rect x="${x(9) - 16}" y="348" width="32" height="156" rx="14" fill="#ffd36b"/>
      ${cols.map((c) => [0, 1, 2, 3, 4].map((r) => hole(x(c), 148 + r * 30, c === 4) + hole(x(c), 366 + r * 30, c === 9)).join('')).join('')}
      <rect x="15.5" y="302" width="599" height="30" fill="#d8d3c4"/>
      ${'abcde'.split('').map((t, r) => text(34, 154 + r * 30, t, { size: 16, fill: '#7b8890' })).join('')}${'fghij'.split('').map((t, r) => text(34, 372 + r * 30, t, { size: 16, fill: '#7b8890' })).join('')}
      <g fill="none" stroke="#b7791f" stroke-width="3"><path d="M590 70 H660"/><path d="M606 317 H660"/><path d="M${x(9) + 16} 440 H660"/></g>
      ${note(66, 'Long rails', '+ and − power lines')}${note(312, 'Middle gap', 'separates the two halves')}${note(434, 'These 5 holes', 'are joined inside')}`);
  },
  ledLegs: () => svg(900, 540, `
    <g transform="translate(80 92) scale(1.95)">${led({ lit: true })}</g>
    <g fill="none" stroke="#b7791f" stroke-width="3"><path d="M170 396 H430"/><path d="M232 488 H430"/></g>
    <rect x="430" y="352" width="450" height="82" rx="14" fill="#e8eef0"/>${text(454, 387, 'Short leg (−)', { size: 28, anchor: 'start', weight: 700 })}${text(454, 418, 'goes towards GND', { size: 23, anchor: 'start', weight: 400 })}
    <rect x="430" y="448" width="450" height="82" rx="14" fill="#fff1d6"/>${text(454, 483, 'Long leg (+)', { size: 28, anchor: 'start', weight: 700 })}${text(454, 514, 'goes towards the pin', { size: 23, anchor: 'start', weight: 400 })}
    ${text(430, 62, 'Its symbol in a circuit drawing', { size: 27, anchor: 'start', weight: 700 })}
    <g transform="translate(430 100)" stroke="${INK}" stroke-width="6" fill="none"><path d="M0 70 H120 M200 70 H320"/><path d="M120 24 L200 70 L120 116 Z" fill="#e5484d"/><path d="M200 24 V116"/><path d="M176 10 l26 -26 m-13 0 h13 v13 M206 22 l26 -26 m-13 0 h13 v13" stroke="#f08c00" stroke-width="5"/></g>
    ${text(440, 214, '+', { size: 34, weight: 700 })}${text(740, 212, '−', { size: 34, weight: 700 })}
    <path d="M448 258 H720" stroke="#22a06b" stroke-width="6"/><path d="M716 244 L744 258 L716 272 Z" fill="#22a06b"/>${text(590, 298, 'current flows this way only', { size: 23, weight: 400 })}`),
  withoutResistor: () => svg(620, 320, `
    <path d="M40 240 H250 M283 240 H580" stroke="#f08c00" stroke-width="9"/><path d="M281 210 V240" stroke="#98a3aa" stroke-width="7"/><g transform="translate(322 74) scale(-.95 .95)">${led({ burnt: true, legs: [150, 176] })}</g>
    ${arrows([72, 112, 152, 366, 406, 446], 240, '#e5484d', true)}${ends}`),
  withResistor: () => svg(620, 320, `
    <path d="M40 240 H188 M222 240 H580" stroke="#f08c00" stroke-width="9"/><path d="M220 210 V240" stroke="#98a3aa" stroke-width="7"/><g transform="translate(261 74) scale(-.95 .95)">${led({ lit: true, legs: [150, 176] })}</g>${resistor(330, 240)}
    ${arrows([92, 262, 532], 240, '#22a06b', false)}${ends}${text(410, 296, '330 Ω', { size: 25, weight: 700 })}`),
  /** The pin's voltage over time, with the LED above each part. */
  highLow: () => {
    const w = 240;
    const x = (i) => 120 + i * w;
    const each = [0, 1, 2, 3];
    return svg(1240, 520, `
      ${each.map((i) => `<rect x="${x(i)}" y="10" width="${w}" height="430" fill="${i % 2 ? '#f1f4f5' : '#fff5e0'}"/>
        <g transform="translate(${x(i) + w / 2 - 33} 34) scale(.55)">${i % 2 ? led() : `<circle cx="60" cy="62" r="84" fill="#ff5a4f" opacity=".2"/>${led().replace('#c9343a', '#ff5a4f')}`}</g>
        ${text(x(i) + w / 2, 196, i % 2 ? 'OFF' : 'ON', { size: 28, weight: 700, fill: i % 2 ? '#5c6b73' : '#c26f00' })}${text(x(i) + w / 2, 490, '1 second', { size: 25, weight: 400 })}<path d="M${x(i) + 8} 458 H${x(i) + w - 8}" stroke="#9fb0b7" stroke-width="3"/>`).join('')}
      <path d="M${x(0)} 240 V440 H${x(4) + 40}" fill="none" stroke="${INK}" stroke-width="4"/>
      <path d="M${x(0)} 420 V270 H${x(1)} V420 H${x(2)} V270 H${x(3)} V420 H${x(4)}" fill="none" stroke="#f08c00" stroke-width="9" stroke-linejoin="round"/>
      ${text(106, 279, '5 V', { size: 28, anchor: 'end', weight: 700 })}${text(106, 430, '0 V', { size: 28, anchor: 'end', weight: 700 })}
      ${each.map((i) => text(x(i) + w / 2, i % 2 ? 400 : 320, i % 2 ? 'LOW' : 'HIGH', { size: 32, weight: 700, fill: TEAL })).join('')}${text(x(4) + 30, 490, 'time →', { size: 25, anchor: 'start', fill: TEAL })}`);
  },
};

/** When lights are on, as one strip per light: [[[on, length], …], …]. `on` may be a colour. */
export function pattern(rows) {
  const h = 34;
  return svg(300, rows.length * (h + 12) - 12, rows.map((row, r) => {
    const total = row.reduce((sum, [, n]) => sum + n, 0);
    let x = 0;
    return row.map(([on, n]) => {
      const w = (n / total) * 300;
      const out = `<rect x="${x + 1.5}" y="${r * (h + 12)}" width="${w - 3}" height="${h}" rx="5" fill="${on ? (on === 1 ? '#ff5a4f' : on) : '#dfe6e9'}"/>`;
      x += w;
      return out;
    }).join('');
  }).join(''));
}
