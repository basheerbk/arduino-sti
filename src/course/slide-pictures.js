// Turns the name of a picture into HTML. A name is one of:
//   'uno', 'dht', 'servo' …        a part (public/course/parts)
//   'led:green', 'lit:red'         an LED, off or on
//   'lcd:Temp: 25 C|Humidity …'    an LCD with two rows
//   'code:delay(500);'             a line of code ("|" starts a new line)
//   'num:512|steps'                a large number or word, with a small one below
//   'pat:1010|0101'                when lights are on: r g y b or 1 = on, 0 = off, one row per light
//   'wire:red'                     a jumper wire
//   'washer', 'phone:21°' …        a drawing from slide-scenes.js or slide-art.js
//   'lcdPart & buzzer'             two pictures together
// or a function that returns SVG text.
import { ART, led, pattern } from './slide-art.js';
import { SCENES } from './slide-scenes.js';
import { lcd, infrared, driver } from './slide-figures.js';
import { svg, text, INK, TEAL } from './svg-kit.js';

export const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const img = (name) => `<img src="/course/parts/${name}.svg" alt="">`;
const PARTS = { uno: 'uno', button: 'button', buzzer: 'buzzer', resistor: 'resistor-220', pot: 'pot', ldr: 'ldr', sound: 'sound', lcdPart: 'lcd', dht: 'dht', ir: 'ir', ultrasonic: 'ultrasonic', servo: 'servo', stepper: 'stepper', soil: 'soil', water: 'water' };
const WIRES = { red: '#e53935', black: '#22303a', blue: '#1e88e5', yellow: '#f2c200', orange: '#f08c00', brown: '#7a4a2a' };
const LIGHTS = { 1: 1, r: 1, g: '#22a06b', y: '#f2b705', b: '#2f7fb5', w: '#ffd45e' };

const ledSvg = (o) => `<svg viewBox="-34 -34 188 258" aria-hidden="true">${led(o)}</svg>`;
const fit = (t, size, room) => Math.min(size, room / (Math.max(...t.map((l) => l.length)) * 0.56));

const MADE = {
  led: (colour = 'red') => svg(120, 224, led({ colour })),
  lit: (colour = 'red') => ledSvg({ colour, on: true }),
  leds: () => svg(400, 224, ['green', 'yellow', 'red'].map((colour, i) => `<g transform="translate(${i * 138} 0)">${led({ colour })}</g>`).join('')),
  lcd: (rows) => lcd(rows.split('|')),
  code: (t) => {
    const lines = t.split('|'), size = fit(lines, 38, 268);
    const top = 110 - ((lines.length - 1) * size * 1.35) / 2 + size * 0.33;
    return svg(300, 220, `<rect x="4" y="40" width="292" height="140" rx="16" fill="#10242a"/>${lines.map((l, i) => `<text x="150" y="${top + i * size * 1.35}" font-size="${size}" text-anchor="middle" style="font-family:Consolas,monospace" font-weight="700" fill="#e6f4f3">${esc(l)}</text>`).join('')}`);
  },
  num: (t) => {
    const [a, b] = t.split('|'), size = fit([a], 84, 206);
    return svg(300, 220, `<rect x="24" y="30" width="252" height="160" rx="24" fill="#f3faf9" stroke="#14b8b0" stroke-width="7"/>${text(150, (b ? 98 : 112) + size * 0.35, esc(a), { size, weight: 700, fill: TEAL })}${b ? text(150, 172, esc(b), { size: 26, fill: INK }) : ''}`);
  },
  pat: (t) => pattern(t.split('|').map((row) => [...row.matchAll(/(.)\1*/g)].map(([run, k]) => [k === '0' ? 0 : LIGHTS[k], run.length]))),
  wire: (colour) => svg(300, 220, `<path d="M40 150 C110 20 190 220 260 80" fill="none" stroke="${WIRES[colour]}" stroke-width="16"/><path d="M16 178 L40 150 M260 80 L284 52" stroke="#98a3aa" stroke-width="9" stroke-linecap="round"/>`),
  object: () => infrared(true),
  nothing: () => infrared(false),
  driver: () => driver(),
};

export function picture(name) {
  if (typeof name === 'function') return name();
  if (name.includes(' & ')) return `<div class="sl-pair">${name.split(' & ').map((n) => `<div>${picture(n)}</div>`).join('')}</div>`;
  const at = name.indexOf(':');
  const key = at < 0 ? name : name.slice(0, at), detail = at < 0 ? undefined : name.slice(at + 1);
  const draw = MADE[key] ?? SCENES[key] ?? ART[key];
  if (draw) return draw(detail);
  if (PARTS[key]) return img(PARTS[key]);
  throw new Error(`No slide picture called "${name}"`);
}

/** The picture for a line of "What you need" (the first word of each part on the handout). */
export function partPicture(kind) {
  const [type, value] = kind.split(':');
  const name = { breadboard: 'breadboardPart', buttonModule: 'button', dht11: 'dht', irSensor: 'ir', lcd: 'lcdPart', wires: value === '2' ? 'twoWires' : 'wires' }[type];
  return type === 'led' ? `led:${value}` : type === 'resistor' ? 'resistor' : (name ?? type);
}
