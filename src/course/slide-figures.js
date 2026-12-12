// Larger drawings that explain one idea: signals, ranges, limits, angles and the LCD.
// Each function returns SVG text. Used by decks.js and slide-pictures.js.
import { svg, text, INK, TEAL } from './svg-kit.js';

const ORANGE = '#f08c00', GREEN = '#22a06b', RED = '#e5484d', GREY = '#9fb0b7', WARM = '#fff1d6', SOFT = '#f3faf9';
const line = (d, colour = INK, w = 6, more = '') => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const box = (x, y, w, h, r, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
const big = (x, y, t, o = {}) => text(x, y, t, { size: 30, weight: 700, ...o });
const small = (x, y, t, o = {}) => text(x, y, t, { size: 25, weight: 400, ...o });
const tip = (x, y, colour = TEAL, turn = 0) => `<path transform="translate(${x} ${y}) rotate(${turn})" d="M-22 -14 L4 0 L-22 14 Z" fill="${colour}"/>`;

/** A 16 × 2 LCD showing two rows of text. A "#" is a filled block. */
export function lcd(rows, { cursor = false } = {}) {
  const cw = 24, ch = 42, x0 = 48, y0 = 48;
  const cell = (c, r) => [x0 + c * cw, y0 + r * (ch + 8)];
  const cells = [0, 1].flatMap((r) => [...Array(16).keys()].map((c) => {
    const [x, y] = cell(c, r), t = rows[r]?.[c] ?? ' ';
    const here = cursor && c === cursor[0] && r === cursor[1];
    return `${box(x + 1, y, cw - 2, ch, 2, here ? '#fff3a6' : t === '#' ? '#1c2a05' : '#93c61f')}${t === ' ' || t === '#' ? '' : `<text x="${x + cw / 2}" y="${y + 31}" font-size="31" text-anchor="middle" style="font-family:Consolas,monospace" font-weight="700" fill="#1c2a05">${t.replace('&', '&amp;').replace('<', '&lt;')}</text>`}`;
  })).join('');
  return svg(480, 188, `${box(2, 2, 476, 184, 10, '#0f7d4c')}${box(24, 24, 432, 140, 6, '#14201c')}${box(38, 38, 404, 112, 4, '#86b81a')}${cells}${[[13, 13], [467, 13], [13, 175], [467, 175]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#d7e6dd"/>`).join('')}`);
}

/** The LCD's places with their column and row numbers. */
export function lcdGrid(rows, cursor) {
  const inner = lcd(rows, { cursor }).replace('<svg ', '<svg x="110" y="66" width="860" height="337" ');
  const x = (c) => 110 + ((48 + (c + 0.5) * 24) * 860) / 480;
  return svg(1040, 440, `${inner}${[...Array(16).keys()].map((c) => text(x(c), 46, c, { size: 25, weight: 700, fill: TEAL })).join('')}${text(96, 196, 'row 0', { size: 25, weight: 700, fill: TEAL, anchor: 'end' })}${text(96, 288, 'row 1', { size: 25, weight: 700, fill: TEAL, anchor: 'end' })}${text(x(cursor[0]), 432, 'column 0, row 1', { size: 25, weight: 700, fill: '#b7791f', anchor: 'start' })}${line(`M${x(cursor[0])} 404 V330`, '#b7791f', 4)}`);
}

/** A digital signal that changes once. `up`: LOW, HIGH, LOW; otherwise HIGH, LOW, HIGH. */
export function pulse({ up = true, during, mark }) {
  const hi = 120, lo = 300, rest = up ? lo : hi, act = up ? hi : lo;
  return svg(1040, 440, `${box(340, 60, 360, 290, 0, WARM)}${line(`M110 ${rest} H340 V${act} H700 V${rest} H990`, ORANGE, 10)}
    ${big(92, hi + 10, 'HIGH', { anchor: 'end' })}${big(92, lo + 10, 'LOW', { anchor: 'end' })}${line('M110 350 H1000', GREY, 3)}${small(990, 384, 'time →', { anchor: 'end', fill: TEAL })}
    ${big(520, 44, during)}<circle cx="340" cy="210" r="20" fill="none" stroke="${RED}" stroke-width="7"/>${line('M340 236 V390', RED, 5)}${big(340, 424, mark, { fill: RED })}`);
}

/** Two number lines joined by map(). `flip` crosses the lines over. */
export function ranges([a0, a1, aName], [b0, b1, bName], { flip = false, mid } = {}) {
  const bar = (y, id, n0, n1, name, dark) => `${box(150, y, 740, 54, 27, `url(#${id})`)}${big(132, y + 38, n0, { anchor: 'end', size: 34 })}${big(908, y + 38, n1, { anchor: 'start', size: 34 })}${big(520, dark ? y + 98 : y - 22, name, { fill: TEAL })}`;
  const at = (f) => 177 + f * 686;
  const to = (f) => at(flip ? 1 - f : f);
  return svg(1040, 440, `<defs><linearGradient id="ra"><stop offset="0" stop-color="#cfe7e5"/><stop offset="1" stop-color="#14b8b0"/></linearGradient><linearGradient id="rb"><stop offset="0" stop-color="${flip ? ORANGE : '#fdeccb'}"/><stop offset="1" stop-color="${flip ? '#fdeccb' : ORANGE}"/></linearGradient></defs>
    ${bar(64, 'ra', a0, a1, aName)}${bar(310, 'rb', flip ? b1 : b0, flip ? b0 : b1, bName, true)}
    ${[0, 0.5, 1].map((f) => line(`M${at(f)} 122 L${to(f)} 296`, TEAL, 4, 'stroke-dasharray="2 12"') + tip(to(f), 300, TEAL, flip && f !== 0.5 ? (f ? 166 : 14) : 90)).join('')}
    ${flip ? '' : `${box(430, 178, 180, 62, 14, '#10242a')}<text x="520" y="219" font-size="32" text-anchor="middle" style="font-family:Consolas,monospace" font-weight="700" fill="#e6f4f3">map()</text>`}${mid ? big(540, 220, mid, { anchor: 'start' }) : ''}`);
}

/** A reading that rises over a limit and falls again. */
export function limit({ name, value, above, below }) {
  return svg(1040, 440, `${box(130, 30, 860, 160, 0, WARM)}${box(130, 190, 860, 190, 0, '#f1f4f5')}
    ${line('M130 330 C260 330 290 320 370 190 S520 76 600 80 S760 120 810 190 S900 320 990 326', ORANGE, 9)}${line('M130 190 H990', RED, 5, 'stroke-dasharray="4 14"')}
    ${line('M130 30 V380 H1000', INK, 4)}${big(118, 200, value, { anchor: 'end', fill: RED })}${big(590, 160, above, { size: 34 })}${big(590, 300, below, { size: 34, fill: '#5c6b73' })}
    ${small(118, 60, name, { anchor: 'end', fill: TEAL })}${small(990, 418, 'time →', { anchor: 'end', fill: TEAL })}`);
}

/** { bar: [[label, size, colour]], axis } from the handout, larger. */
export function timeline({ bar, axis = 'time →' }) {
  const total = bar.reduce((sum, b) => sum + b[1], 0);
  let x = 20;
  return svg(1040, 330, `${bar.map(([t, size, colour]) => {
    const w = (size / total) * 1000, out = `${box(x, 110, w - 8, 120, 16, colour)}${big(x + w / 2 - 4, 182, t, { size: 34, fill: colour === '#e8b30c' ? INK : '#fff' })}`;
    x += w;
    return out;
  }).join('')}${line('M20 268 H1004', GREY, 5)}${tip(1016, 268, GREY)}${small(1010, 310, axis, { anchor: 'end', fill: TEAL })}`);
}

/** { cells: [[top, bottom]], name } from the handout, larger. */
export function cells({ cells: list, name }) {
  const w = Math.min(180, 1000 / list.length), left = (1040 - w * list.length) / 2;
  return svg(1040, 360, `${list.map(([top, bottom], i) => `${big(left + w * (i + 0.5), 74, top, { fill: TEAL, size: 34 })}${box(left + w * i + 6, 96, w - 12, 150, 16, WARM, `stroke="${TEAL}" stroke-width="5"`)}${big(left + w * (i + 0.5), 190, bottom, { size: 54 })}`).join('')}${big(520, 316, name ?? 'ledPins', { fill: TEAL })}`);
}

/** { waves: [[label, cycles]] } from the handout, larger. */
export function waves({ waves: list }) {
  return svg(1040, 440, list.map(([t, n], i) => {
    const y = 180 + i * 215, step = 1000 / (n * 2);
    return `${big(20, y - 116, t, { anchor: 'start' })}${line(`M20 ${y} ${`h${step / 2} v-86 h${step / 2} v86 `.repeat(n * 2)}`, i ? RED : '#2f7fb5', 8)}`;
  }).join(''));
}

/** How long the pin is on in each cycle: [[name, part on (0 to 1), result]]. */
export function duty(list) {
  return svg(1040, 440, list.map(([name, on, result], i) => {
    const y = 110 + i * 145, step = 120;
    const path = on === 0 ? `M200 ${y} h720` : on === 1 ? `M200 ${y} v-70 h720 v70` : `M200 ${y} ${`v-70 h${step * on} v70 h${step * (1 - on)} `.repeat(6)}`;
    return `${big(170, y - 22, name, { anchor: 'end', size: 38 })}${line(path, ORANGE, 8)}${big(944, y - 22, result, { anchor: 'start' })}`;
  }).join(''));
}

/** The sound going out to an object and coming back. */
export const echo = () => svg(1040, 440, `${box(30, 110, 130, 220, 14, '#2f7fb5')}${[170, 270].map((y) => `<circle cx="108" cy="${y}" r="38" fill="#c3ced2"/><circle cx="108" cy="${y}" r="22" fill="#7d8f98"/>`).join('')}
  ${box(850, 60, 120, 320, 10, '#b98a55')}${line('M190 170 H812', '#14b8b0', 9)}${tip(832, 170, '#14b8b0')}${line('M840 270 H220', ORANGE, 9)}${tip(196, 270, ORANGE, 180)}
  ${[300, 420, 540, 660].map((x) => line(`M${x} 138 q22 32 0 64`, '#14b8b0', 7) + line(`M${x + 60} 238 q-22 32 0 64`, ORANGE, 7)).join('')}
  ${big(505, 106, 'Ping goes out', { fill: TEAL })}${big(505, 356, 'Echo comes back', { fill: '#b7690a' })}${big(95, 86, 'Sensor')}${big(910, 42, 'Object')}
  ${line('M190 400 H836', INK, 4)}${line('M190 386 V414 M836 386 V414', INK, 4)}${big(513, 434, 'distance', { size: 27 })}`);

/** Angles on a half circle: marks = [[degrees, label]]; `fan` draws a beam at each one. */
export function angles(marks, { fan = false, right = false } = {}) {
  const at = (deg, r) => { const a = ((right ? deg : 180 - deg) * Math.PI) / 180; return [520 + Math.cos(a) * r, 400 - Math.sin(a) * r]; };
  const beams = fan ? [...Array(11).keys()].map((i) => { const [x, y] = at(15 + i * 15, 318); return line(`M520 400 L${x} ${y}`, '#14b8b0', 5, 'opacity=".45"'); }).join('') : '';
  return svg(1040, 440, `<path d="M190 400 A330 330 0 0 1 850 400 Z" fill="${SOFT}" stroke="${TEAL}" stroke-width="5"/>${beams}${marks.map(([deg, label, strong]) => {
    const [x, y] = at(deg, 320), [tx, ty] = at(deg, 372);
    const side = Math.abs(tx - 520) < 40 ? 'middle' : tx < 520 ? 'end' : 'start';
    return `${line(`M520 400 L${x} ${y}`, strong ? RED : INK, strong ? 13 : 7)}${big(side === 'end' ? tx + 30 : side === 'start' ? tx - 30 : tx, Math.min(ty + (side === 'middle' ? 22 : 8), 400), label, { anchor: side, size: 34 })}`;
  }).join('')}${fan ? `<circle cx="679" cy="172" r="24" fill="${RED}"/>${line('M704 160 L800 108', RED, 4)}${big(808, 108, 'object', { anchor: 'start', fill: RED })}` : ''}${box(470, 372, 100, 56, 10, '#2f7fb5')}<circle cx="520" cy="400" r="16" fill="#fff"/>`);
}

/** One LCD character: 8 lines of 5 dots, with the code of each line. */
export function dots(lines) {
  return svg(1040, 460, `${lines.map((l, r) => [...l].map((b, c) => box(250 + c * 54, 12 + r * 54, 48, 48, 6, b === '1' ? '#1c2a05' : '#b7d86a')).join('') + `<text x="600" y="${47 + r * 54}" font-size="34" style="font-family:Consolas,monospace" font-weight="700" fill="${INK}">0b${l}</text>`).join('')}`);
}

/** Beeps at three distances. */
export const beeps = () => svg(1040, 440, [['80 cm', 5, '#22a06b', 'slow'], ['40 cm', 9, '#e8890c', 'faster'], ['20 cm', 17, RED, 'very fast']].map(([t, n, c, how], i) => {
  const y = 60 + i * 140, step = 660 / n;
  return `${big(150, y + 50, t, { anchor: 'end', size: 36 })}${[...Array(n).keys()].map((k) => box(190 + k * step, y, 18, 74, 6, c)).join('')}${line(`M190 ${y + 92} H850`, '#dfe6e9', 5)}${big(876, y + 50, how, { anchor: 'start', fill: c })}`;
}).join(''));

/** Time now, take away the time at the start. */
export const passed = () => svg(1040, 400, `${line('M40 210 H990', INK, 6)}${tip(1006, 210, INK)}${box(300, 178, 520, 64, 0, '#fdeccb')}${line('M300 130 V290', GREEN, 8)}${line('M820 130 V290', RED, 8)}
  ${big(300, 106, '4.0 s')}${small(300, 66, 'you press: start time', { size: 27 })}${big(820, 106, '11.5 s')}${small(820, 66, 'time now', { size: 27 })}${big(560, 222, '7.5 s passed', { size: 36 })}${big(560, 366, '11.5 − 4.0 = 7.5', { size: 42, fill: TEAL })}${small(40, 256, '0 s', { anchor: 'start' })}`);

/** The button module with its three legs named. */
export const buttonLegs = () => svg(1040, 440, `<image href="/course/parts/button.svg" x="90" y="4" width="360" height="430"/>
  ${[['S', 'pin 2', 'HIGH while pressed', SOFT, 80], ['+', '5V', 'gives it power', WARM, 200], ['−', 'GND', 'ground', '#e8eef0', 320]].map(([leg, to, what, c, y]) => `${box(560, y - 46, 440, 100, 16, c, `stroke="${TEAL}" stroke-width="4"`)}${big(606, y + 18, leg, { size: 46 })}${line(`M652 ${y + 4} H700`, TEAL, 6)}${tip(718, y + 4)}${big(740, y, to, { anchor: 'start', size: 32 })}${small(740, y + 34, what, { anchor: 'start' })}`).join('')}`);

/** An infrared sensor with and without something in front of it. */
export const infrared = (object) => svg(300, 220, `<image href="/course/parts/ir.svg" x="4" y="34" width="110" height="150"/>${line('M118 84 H196', RED, 7, 'stroke-dasharray="2 14"')}${tip(object ? 208 : 286, 84, RED)}${object ? `${line('M206 132 H140', ORANGE, 7, 'stroke-dasharray="2 14"')}${tip(124, 132, ORANGE, 180)}${box(220, 40, 66, 140, 6, '#b98a55')}` : line('M196 84 H268', RED, 7, 'stroke-dasharray="2 14"')}`);

/** A small board with a chip: the motor driver. */
export const driver = () => svg(300, 220, `${box(50, 14, 200, 192, 10, '#1f8a5b')}${box(112, 66, 76, 92, 5, '#1a242b')}${[0, 1, 2, 3, 4].flatMap((i) => [102, 188].map((x) => box(x, 72 + i * 17, 10, 8, 1, '#c3ced2'))).join('')}${[0, 1, 2, 3].map((i) => `<circle cx="${84 + i * 44}" cy="38" r="9" fill="#ff6a5f"/>`).join('')}${box(96, 176, 108, 18, 3, '#f4f7f8')}`);
