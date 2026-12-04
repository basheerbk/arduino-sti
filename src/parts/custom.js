// Custom SVG parts that wokwi-elements doesn't provide.
// Every part exposes `pinInfo` ([{name, x, y}] in px, relative to its top-left)
// and `setState(patch)` to change what it shows.

export const PITCH = 9.6; // 0.1 inch at 96 dpi
const P = PITCH;

class SvgPart extends HTMLElement {
  static W = 50;
  static H = 50;
  static PINS = [];
  static DEFAULTS = {};

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.state = { ...this.constructor.DEFAULTS };
  }

  connectedCallback() {
    this.render();
  }

  get pinInfo() {
    return this.constructor.PINS;
  }

  setState(patch) {
    let changed = false;
    for (const k in patch) {
      if (this.state[k] !== patch[k]) {
        this.state[k] = patch[k];
        changed = true;
      }
    }
    if (changed && this.isConnected) this.render();
  }

  render() {
    const { W, H } = this.constructor;
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; width: ${W}px; height: ${H}px; }
        svg { display: block; overflow: visible; }
        text { font-family: Arial, sans-serif; user-select: none; }
        ${this.css?.() ?? ''}
      </style>
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${this.svg(this.state)}</svg>`;
  }
}

/** Male header pins: little black base + gold pin ending exactly at the pin point. */
function headerPins(pins, dir = 'down', labels = true) {
  return pins
    .map(({ name, x, y, label }) => {
      const t = label ?? name;
      if (dir === 'down') {
        return `<rect x="${x - 3.6}" y="${y - 12}" width="7.2" height="5" fill="#222"/>
          <rect x="${x - 1}" y="${y - 8}" width="2" height="8" fill="#d4af37"/>
          ${labels ? `<text x="${x}" y="${y - 14}" font-size="4.2" fill="#fff" text-anchor="middle">${t}</text>` : ''}`;
      }
      if (dir === 'up') {
        return `<rect x="${x - 3.6}" y="${y + 7}" width="7.2" height="5" fill="#222"/>
          <rect x="${x - 1}" y="${y}" width="2" height="8" fill="#d4af37"/>
          ${labels ? `<text x="${x}" y="${y + 17.5}" font-size="4.2" fill="#fff" text-anchor="middle">${t}</text>` : ''}`;
      }
      // left
      return `<rect x="${x + 7}" y="${y - 3.6}" width="5" height="7.2" fill="#222"/>
        <rect x="${x}" y="${y - 1}" width="8" height="2" fill="#d4af37"/>
        ${labels ? `<text x="${x + 14}" y="${y + 1.6}" font-size="4.2" fill="#fff">${t}</text>` : ''}`;
    })
    .join('');
}

function smdLed(x, y, on, color = '#39ff6a') {
  return `<rect x="${x - 2.5}" y="${y - 1.5}" width="5" height="3" rx="0.5" fill="${on ? color : '#ddd'}"
    ${on ? `style="filter: drop-shadow(0 0 3px ${color})"` : ''}/>`;
}

// ---------------------------------------------------------------- Breadboard

const BB_COLS = 30;
const BB_X0 = 1.5 * P;
const BB_ROWS = {
  tp: 1 * P, tn: 2 * P,
  a: 4 * P, b: 5 * P, c: 6 * P, d: 7 * P, e: 8 * P,
  f: 10 * P, g: 11 * P, h: 12 * P, i: 13 * P, j: 14 * P,
  bn: 16 * P, bp: 17 * P,
};
const RAILS = ['tp', 'tn', 'bn', 'bp'];
const railHole = (col) => col % 6 !== 0; // groups of 5, like a real board

function breadboardPins() {
  const pins = [];
  for (const [row, y] of Object.entries(BB_ROWS)) {
    for (let col = 1; col <= BB_COLS; col++) {
      if (RAILS.includes(row) && !railHole(col)) continue;
      pins.push({ name: `${row}${col}`, x: BB_X0 + (col - 1) * P, y });
    }
  }
  return pins;
}

/** Position of a breadboard hole (e.g. "f14", "bn3") relative to the breadboard's top-left. */
export function breadboardHole(name) {
  const m = /^([a-j]|tp|tn|bp|bn)(\d+)$/.exec(name);
  if (!m) throw new Error(`Bad breadboard hole ${name}`);
  return { x: BB_X0 + (Number(m[2]) - 1) * P, y: BB_ROWS[m[1]] };
}

/** Groups of breadboard holes that are connected inside the board. */
export function breadboardStrips() {
  const groups = [];
  for (let col = 1; col <= BB_COLS; col++) {
    groups.push(['a', 'b', 'c', 'd', 'e'].map((r) => `${r}${col}`));
    groups.push(['f', 'g', 'h', 'i', 'j'].map((r) => `${r}${col}`));
  }
  for (const rail of RAILS) {
    const g = [];
    for (let col = 1; col <= BB_COLS; col++) if (railHole(col)) g.push(`${rail}${col}`);
    groups.push(g);
  }
  return groups;
}

class Breadboard extends SvgPart {
  static W = BB_X0 * 2 + (BB_COLS - 1) * P;
  static H = 18 * P + 0.6 * P;
  static PINS = breadboardPins();

  svg() {
    const W = Breadboard.W;
    const holes = Breadboard.PINS.map(
      (p) => `<rect x="${p.x - 1.4}" y="${p.y - 1.4}" width="2.8" height="2.8" rx="0.5" fill="#3a3a3a"/>`,
    ).join('');
    const nums = [];
    for (let col = 1; col <= BB_COLS; col++) {
      if (col === 1 || col % 5 === 0) {
        const x = BB_X0 + (col - 1) * P;
        nums.push(`<text x="${x}" y="${3 * P + 1.5}" font-size="4.5" fill="#888" text-anchor="middle">${col}</text>`);
        nums.push(`<text x="${x}" y="${15 * P + 1.5}" font-size="4.5" fill="#888" text-anchor="middle">${col}</text>`);
      }
    }
    const letters = 'abcdefghij'
      .split('')
      .map((r) => `<text x="5" y="${BB_ROWS[r] + 1.6}" font-size="4.5" fill="#888" text-anchor="middle">${r}</text>
        <text x="${W - 5}" y="${BB_ROWS[r] + 1.6}" font-size="4.5" fill="#888" text-anchor="middle">${r}</text>`)
      .join('');
    const railLine = (y, color) => `<line x1="${P}" x2="${W - P}" y1="${y}" y2="${y}" stroke="${color}" stroke-width="0.8"/>`;
    return `
      <rect x="0" y="0" width="${W}" height="${Breadboard.H}" rx="4" fill="#f1f1ee" stroke="#cfcfc8"/>
      ${railLine(0.45 * P, '#d33')}${railLine(2.55 * P, '#36c')}
      ${railLine(15.45 * P, '#36c')}${railLine(17.55 * P, '#d33')}
      <text x="4" y="${BB_ROWS.tp + 1.8}" font-size="6" fill="#d33">+</text>
      <text x="4" y="${BB_ROWS.tn + 1.8}" font-size="6" fill="#36c">–</text>
      <text x="4" y="${BB_ROWS.bn + 1.8}" font-size="6" fill="#36c">–</text>
      <text x="4" y="${BB_ROWS.bp + 1.8}" font-size="6" fill="#d33">+</text>
      <rect x="${P}" y="${8.75 * P}" width="${W - 2 * P}" height="${0.5 * P}" fill="#e2e2dc"/>
      ${nums.join('')}${letters}${holes}`;
  }
}

// ---------------------------------------------------------------- Button module

class ButtonModule extends SvgPart {
  static W = 6 * P;
  static H = 7 * P;
  static PINS = [
    { name: 'OUT', x: 2 * P, y: 7 * P, label: 'S' },
    { name: 'VCC', x: 3 * P, y: 7 * P, label: '+' },
    { name: 'GND', x: 4 * P, y: 7 * P, label: '–' },
  ];
  static DEFAULTS = { pressed: false, powered: false };

  constructor() {
    super();
    const release = () => {
      if (!this.state.pressed) return;
      this.setState({ pressed: false });
      this.dispatchEvent(new Event('button-release'));
    };
    this.shadowRoot.addEventListener('pointerdown', (e) => {
      if (!e.target.closest?.('.cap')) return;
      this.setState({ pressed: true });
      this.dispatchEvent(new Event('button-press'));
      window.addEventListener('pointerup', release, { once: true });
    });
  }

  css() {
    return '.cap { cursor: pointer; }';
  }

  svg({ pressed, powered }) {
    return `
      <rect x="1" y="1" width="${6 * P - 2}" height="${7 * P - 10}" rx="3" fill="#1d4f91"/>
      <circle cx="6" cy="6" r="2" fill="#0d2f5c"/><circle cx="${6 * P - 6}" cy="6" r="2" fill="#0d2f5c"/>
      <rect x="${3 * P - 9}" y="11" width="18" height="18" rx="1.5" fill="#333"/>
      <g class="cap">
        <circle cx="${3 * P}" cy="20" r="${pressed ? 6 : 7}" fill="${pressed ? '#a3141b' : '#e0262f'}" stroke="#7a0e13" stroke-width="0.8"/>
      </g>
      ${smdLed(3 * P + 16, 36, powered, '#ff3b3b')}
      <text x="${3 * P - 14}" y="38" font-size="4.5" fill="#fff">BUTTON</text>
      ${headerPins(ButtonModule.PINS)}`;
  }
}

// ---------------------------------------------------------------- IR obstacle sensor

class IRSensor extends SvgPart {
  static W = 6 * P;
  static H = 9 * P;
  static PINS = [
    { name: 'VCC', x: 2 * P, y: 9 * P },
    { name: 'GND', x: 3 * P, y: 9 * P },
    { name: 'OUT', x: 4 * P, y: 9 * P },
  ];
  static DEFAULTS = { obstacle: false, powered: false };

  css() {
    return 'svg { cursor: pointer; }';
  }

  svg({ obstacle, powered }) {
    const W = IRSensor.W;
    return `
      ${obstacle ? `<rect x="4" y="-16" width="${W - 8}" height="8" rx="2" fill="#8d6e63" opacity="0.85"/>
        <text x="${W / 2}" y="-10" font-size="5" fill="#fff" text-anchor="middle">OBSTACLE</text>` : ''}
      <rect x="1" y="12" width="${W - 2}" height="${9 * P - 22}" rx="3" fill="#1d4f91"/>
      <rect x="${W / 2 - 15}" y="0" width="9" height="16" rx="4.5" fill="#cfe8ff" stroke="#9bb"/>
      <rect x="${W / 2 + 6}" y="0" width="9" height="16" rx="4.5" fill="#222" stroke="#000"/>
      <rect x="${W / 2 - 7}" y="24" width="14" height="14" rx="1" fill="#2c6fd1" stroke="#174a91"/>
      <circle cx="${W / 2}" cy="31" r="4.5" fill="#f4f4f4"/><line x1="${W / 2 - 3}" y1="31" x2="${W / 2 + 3}" y2="31" stroke="#888" stroke-width="1"/>
      ${smdLed(14, 46, powered, '#ff3b3b')}${smdLed(W - 14, 46, powered && obstacle, '#39ff6a')}
      <text x="14" y="53" font-size="3.6" fill="#fff" text-anchor="middle">PWR</text>
      <text x="${W - 14}" y="53" font-size="3.6" fill="#fff" text-anchor="middle">OBS</text>
      <text x="${W / 2}" y="62" font-size="4.5" fill="#fff" text-anchor="middle">IR SENSOR</text>
      ${headerPins(IRSensor.PINS)}`;
  }
}

// ---------------------------------------------------------------- Soil moisture sensor

class SoilSensor extends SvgPart {
  static W = 7 * P;
  static H = 15 * P;
  static PINS = [
    { name: 'VCC', x: 2 * P, y: 0 },
    { name: 'GND', x: 3 * P, y: 0 },
    { name: 'DO', x: 4 * P, y: 0 },
    { name: 'AO', x: 5 * P, y: 0 },
  ];
  static DEFAULTS = { moisture: 30, powered: false, wet: false };

  svg({ moisture, powered, wet }) {
    const W = SoilSensor.W;
    const soil = `hsl(28, ${35 + moisture * 0.2}%, ${42 - moisture * 0.25}%)`;
    return `
      <rect x="1" y="12" width="${W - 2}" height="34" rx="3" fill="#1d4f91"/>
      <rect x="${W / 2 - 7}" y="20" width="12" height="12" rx="1" fill="#2c6fd1" stroke="#174a91"/>
      <circle cx="${W / 2 - 1}" cy="26" r="4" fill="#f4f4f4"/>
      ${smdLed(W - 10, 22, powered, '#ff3b3b')}${smdLed(W - 10, 30, powered && wet, '#39ff6a')}
      <text x="${W / 2}" y="42" font-size="4.2" fill="#fff" text-anchor="middle">SOIL MOISTURE</text>
      <path d="M ${W / 2 - 4} 46 C ${W / 2 - 4} 54, ${W / 2 - 10} 56, ${W / 2 - 10} 62" stroke="#c62828" stroke-width="1.6" fill="none"/>
      <path d="M ${W / 2 + 4} 46 C ${W / 2 + 4} 54, ${W / 2 + 10} 56, ${W / 2 + 10} 62" stroke="#222" stroke-width="1.6" fill="none"/>
      <rect x="4" y="96" width="${W - 8}" height="${15 * P - 96}" rx="4" fill="${soil}"/>
      <path d="M 12 62 h ${W - 24} v 18 h -6 v 58 l -4 6 l -4 -6 v -58 h -${W - 48} v 58 l -4 6 l -4 -6 v -58 h -6 z" fill="#c9a227" stroke="#8a6d10" stroke-width="0.6"/>
      <text x="${W / 2}" y="73" font-size="4" fill="#5b4500" text-anchor="middle">PROBE</text>
      <text x="${W / 2}" y="${15 * P - 4}" font-size="5" fill="#fff" text-anchor="middle">${Math.round(moisture)}% wet</text>
      ${headerPins(SoilSensor.PINS, 'up')}`;
  }
}

// ---------------------------------------------------------------- Water level sensor

class WaterSensor extends SvgPart {
  static W = 5 * P;
  static H = 13 * P;
  static PINS = [
    { name: 'S', x: 1.5 * P, y: 0, label: 'S' },
    { name: 'VCC', x: 2.5 * P, y: 0, label: '+' },
    { name: 'GND', x: 3.5 * P, y: 0, label: '–' },
  ];
  static DEFAULTS = { level: 20, powered: false };

  svg({ level, powered }) {
    const W = WaterSensor.W;
    const H = WaterSensor.H;
    const top = 40;
    const traceH = H - top - 4;
    const traces = [];
    for (let i = 0; i < 10; i++) {
      const x = 7 + i * ((W - 14) / 9);
      traces.push(`<rect x="${x - 1}" y="${top + (i % 2 ? 0 : 6)}" width="2" height="${traceH - 6}" fill="#e9c46a"/>`);
    }
    const waterH = (traceH * level) / 100;
    return `
      <rect x="1" y="12" width="${W - 2}" height="${H - 13}" rx="3" fill="#c62828"/>
      ${smdLed(W / 2, 22, powered, '#ff3b3b')}
      <text x="${W / 2}" y="32" font-size="4.2" fill="#fff" text-anchor="middle">WATER</text>
      ${traces.join('')}
      <rect x="1" y="${H - 1 - waterH}" width="${W - 2}" height="${waterH}" fill="#2196f3" opacity="0.45"/>
      <text x="${W / 2}" y="${H + 8}" font-size="5" fill="#9ad" text-anchor="middle">${Math.round(level)}% level</text>
      ${headerPins(WaterSensor.PINS, 'up')}`;
  }
}

// ---------------------------------------------------------------- DHT11 module

class DHT11 extends SvgPart {
  static W = 5 * P;
  static H = 9 * P;
  static PINS = [
    { name: 'DATA', x: 1.5 * P, y: 9 * P, label: 'S' },
    { name: 'VCC', x: 2.5 * P, y: 9 * P, label: '+' },
    { name: 'GND', x: 3.5 * P, y: 9 * P, label: '–' },
  ];
  static DEFAULTS = { temperature: 25, humidity: 60, powered: false };

  svg({ temperature, humidity, powered }) {
    const W = DHT11.W;
    const grid = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 4; c++) {
        grid.push(`<rect x="${10 + c * 7.5}" y="${7 + r * 7}" width="5" height="4.2" rx="0.6" fill="#0d47a1"/>`);
      }
    }
    return `
      <rect x="1" y="36" width="${W - 2}" height="${9 * P - 46}" rx="3" fill="#1d4f91"/>
      <rect x="6" y="2" width="${W - 12}" height="44" rx="2" fill="#4fa3f7" stroke="#2a74c9"/>
      ${grid.join('')}
      ${smdLed(W - 8, 52, powered, '#ff3b3b')}
      <text x="${W / 2}" y="57" font-size="4.2" fill="#fff" text-anchor="middle">DHT11</text>
      <text x="${W / 2}" y="64" font-size="4" fill="#cde" text-anchor="middle">${temperature}°C ${humidity}%</text>
      ${headerPins(DHT11.PINS)}`;
  }
}

// ---------------------------------------------------------------- 28BYJ-48 stepper + ULN2003 driver

class StepperDriver extends SvgPart {
  static W = 22 * P;
  static H = 13 * P;
  static PINS = [
    { name: 'IN1', x: 0, y: 3 * P },
    { name: 'IN2', x: 0, y: 4 * P },
    { name: 'IN3', x: 0, y: 5 * P },
    { name: 'IN4', x: 0, y: 6 * P },
    { name: 'VCC', x: 4 * P, y: 13 * P, label: '+' },
    { name: 'GND', x: 5 * P, y: 13 * P, label: '–' },
  ];
  static DEFAULTS = { angle: 0, coils: [0, 0, 0, 0], powered: false };

  svg({ angle, coils, powered }) {
    const cx = 16 * P;
    const cy = 6.2 * P;
    const leds = ['A', 'B', 'C', 'D']
      .map((n, i) => `${smdLed(5.2 * P + i * 7, 2.2 * P, powered && coils[i], '#ff3b3b')}
        <text x="${5.2 * P + i * 7}" y="${2.2 * P + 7}" font-size="4" fill="#fff" text-anchor="middle">${n}</text>`)
      .join('');
    return `
      <rect x="6" y="6" width="${10 * P}" height="${13 * P - 16}" rx="3" fill="#1b7a3a"/>
      <rect x="${3 * P}" y="${4 * P}" width="${4.4 * P}" height="${2.4 * P}" rx="1" fill="#222"/>
      <text x="${5.2 * P}" y="${5.4 * P}" font-size="4.5" fill="#ddd" text-anchor="middle">ULN2003</text>
      ${leds}
      <rect x="${8 * P}" y="${3 * P}" width="${1.6 * P}" height="${6 * P}" fill="#f5f5f5" stroke="#bbb"/>
      <text x="${5.2 * P}" y="${9.6 * P}" font-size="4.2" fill="#fff" text-anchor="middle">5-12V</text>
      <path d="M ${9.6 * P} ${4 * P} C ${11 * P} ${4 * P}, ${11 * P} ${cy}, ${cx - 4 * P} ${cy}" stroke="#2962ff" stroke-width="1.4" fill="none"/>
      <path d="M ${9.6 * P} ${5 * P} C ${11 * P} ${5 * P}, ${11 * P} ${cy + 3}, ${cx - 4 * P} ${cy + 3}" stroke="#ff4081" stroke-width="1.4" fill="none"/>
      <path d="M ${9.6 * P} ${6 * P} C ${11 * P} ${6 * P}, ${11 * P} ${cy + 6}, ${cx - 4 * P} ${cy + 6}" stroke="#ffd600" stroke-width="1.4" fill="none"/>
      <path d="M ${9.6 * P} ${7 * P} C ${11 * P} ${7 * P}, ${11 * P} ${cy + 9}, ${cx - 4 * P} ${cy + 9}" stroke="#ff6d00" stroke-width="1.4" fill="none"/>
      <rect x="${cx - 6 * P}" y="${cy - 0.8 * P}" width="${12 * P}" height="${1.6 * P}" rx="${0.8 * P}" fill="#bdbdbd"/>
      <circle cx="${cx}" cy="${cy}" r="${4.4 * P}" fill="#cfd8dc" stroke="#90a4ae" stroke-width="1.2"/>
      <circle cx="${cx}" cy="${cy - 1.2 * P}" r="${2 * P}" fill="#eceff1" stroke="#b0bec5"/>
      <g transform="rotate(${angle} ${cx} ${cy - 1.2 * P})">
        <circle cx="${cx}" cy="${cy - 1.2 * P}" r="${0.7 * P}" fill="#ffd54f" stroke="#c8a415"/>
        <rect x="${cx - 1.2}" y="${cy - 1.2 * P - 3.3 * P}" width="2.4" height="${2.6 * P}" rx="1" fill="#e53935"/>
      </g>
      <text x="${cx}" y="${cy + 3.4 * P}" font-size="4.5" fill="#455a64" text-anchor="middle">28BYJ-48 · ${Math.round(((angle % 360) + 360) % 360)}°</text>
      ${headerPins(StepperDriver.PINS.slice(0, 4), 'left')}
      ${headerPins(StepperDriver.PINS.slice(4))}`;
  }
}

// ---------------------------------------------------------------- 9V battery + snap holder

class Battery9V extends SvgPart {
  static W = 15 * P;
  static H = 6 * P;
  static PINS = [
    { name: '+', x: 0, y: 2 * P },
    { name: '-', x: 0, y: 4 * P },
  ];

  svg() {
    const W = Battery9V.W;
    const H = Battery9V.H;
    return `
      <path d="M 0 ${2 * P} C ${1.5 * P} ${2 * P}, ${1.5 * P} ${2.6 * P}, ${3 * P} ${2.6 * P}" stroke="#e53935" stroke-width="2.2" fill="none"/>
      <path d="M 0 ${4 * P} C ${1.5 * P} ${4 * P}, ${1.5 * P} ${3.4 * P}, ${3 * P} ${3.4 * P}" stroke="#222" stroke-width="2.2" fill="none"/>
      <circle cx="0" cy="${2 * P}" r="1.6" fill="#d4af37"/><circle cx="0" cy="${4 * P}" r="1.6" fill="#d4af37"/>
      <rect x="${3 * P}" y="${1.6 * P}" width="${1.6 * P}" height="${2.8 * P}" rx="1.5" fill="#333"/>
      <rect x="${4.4 * P}" y="2" width="${W - 4.4 * P - 2}" height="${H - 4}" rx="4" fill="#263238"/>
      <rect x="${4.4 * P}" y="2" width="${(W - 4.4 * P) * 0.35}" height="${H - 4}" rx="4" fill="#ffb300"/>
      <text x="${W - 3.4 * P}" y="${H / 2 + 6}" font-size="17" font-weight="bold" fill="#ffb300" text-anchor="middle">9V</text>
      <text x="${4.4 * P + 9}" y="${2 * P + 2}" font-size="6" fill="#263238">+</text>
      <text x="${4.4 * P + 9}" y="${4.4 * P}" font-size="6" fill="#263238">–</text>`;
  }
}

const defs = {
  'sim-breadboard': Breadboard,
  'sim-button-module': ButtonModule,
  'sim-ir-sensor': IRSensor,
  'sim-soil-sensor': SoilSensor,
  'sim-water-sensor': WaterSensor,
  'sim-dht11': DHT11,
  'sim-stepper-driver': StepperDriver,
  'sim-battery-9v': Battery9V,
};
for (const [tag, cls] of Object.entries(defs)) {
  if (!customElements.get(tag)) customElements.define(tag, cls);
}
