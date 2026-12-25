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
  get size() {
    return this.constructor;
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
    const { W, H } = this.size;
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

// ---------------------------------------------------------------- Relay module (1 channel)

class Relay extends SvgPart {
  static W = 18 * P;
  static H = 8 * P;
  static PINS = [
    { name: 'VCC', x: 0, y: 3 * P },
    { name: 'GND', x: 0, y: 4 * P },
    { name: 'IN', x: 0, y: 5 * P },
    { name: 'NO', x: 18 * P, y: 2 * P },
    { name: 'COM', x: 18 * P, y: 4 * P },
    { name: 'NC', x: 18 * P, y: 6 * P },
  ];
  static DEFAULTS = { powered: false, on: false };

  svg({ powered, on }) {
    const { W, H } = Relay;
    const left = 5.4 * P;
    const right = 13.2 * P;
    const arm = on ? 2.6 * P : 5.4 * P; // where the contact inside points to
    const cx = 14.9 * P;
    const screw = ({ name, y }) => `
      <rect x="${W - 9}" y="${y - 2.5}" width="9" height="5" fill="#cfd8dc" stroke="#90a4ae" stroke-width="0.5"/>
      <circle cx="${cx}" cy="${y}" r="6" fill="#cfd8dc" stroke="#607d8b" stroke-width="0.8"/>
      <line x1="${cx - 4}" y1="${y - 2}" x2="${cx + 4}" y2="${y + 2}" stroke="#607d8b" stroke-width="1.6"/>
      <text x="${W - 14}" y="${y - 5}" font-size="5" fill="#fff" text-anchor="middle">${name}</text>`;
    return `
      <rect x="8" y="1" width="${W - 16}" height="${H - 2}" rx="3" fill="#0f5132"/>
      <rect x="${right + 0.4 * P}" y="4" width="${W - right - 0.4 * P - 6}" height="${H - 8}" rx="2" fill="#2e7d32"/>
      <rect x="${left}" y="6" width="${right - left}" height="${H - 12}" rx="2" fill="#1565c0" stroke="#0d3c78"/>
      <text x="${left + 5}" y="${H - 11}" font-size="5" fill="#bbdefb">RELAY 5V</text>
      <g stroke="#fff" stroke-width="1.4" stroke-linecap="round" fill="none">
        <path d="M ${right - 5} ${2 * P} L ${right - 20} ${2 * P} L ${right - 20} ${2.6 * P}"/>
        <path d="M ${right - 5} ${6 * P} L ${right - 20} ${6 * P} L ${right - 20} ${5.4 * P}"/>
        <path d="M ${right - 5} ${4 * P} L ${right - 12} ${4 * P} M ${left + 14} ${4 * P} L ${right - 20} ${arm}"/>
      </g>
      <circle cx="${left + 14}" cy="${4 * P}" r="2" fill="#fff"/>
      <path d="M ${left + 14} ${4 * P} L ${right - 12} ${4 * P}" stroke="#fff" stroke-width="0.5" stroke-dasharray="1.5 1.5"/>
      ${smdLed(2.9 * P, 11, powered, '#ff3b3b')}${smdLed(4.1 * P, 11, powered && on, '#39ff6a')}
      <text x="${2.9 * P}" y="18" font-size="3.6" fill="#fff" text-anchor="middle">PWR</text>
      <text x="${4.1 * P}" y="18" font-size="3.6" fill="#fff" text-anchor="middle">ON</text>
      ${Relay.PINS.slice(3).map(screw).join('')}
      ${headerPins(Relay.PINS.slice(0, 3), 'left')}`;
  }
}

// ---------------------------------------------------------------- Joystick (KY-023)

const STICK = 22; // how far the stick can be pushed (px)
const HOLD = 130; // ms: a press that doesn't move is the push button, not a tilt

/** Drag the stick to tilt it; press it without moving for the button. Events: use, button-press, button-release. */
class Joystick extends SvgPart {
  static W = 13 * P;
  static H = 11 * P;
  static PINS = [
    { name: 'GND', x: 0, y: 3 * P },
    { name: 'VCC', x: 0, y: 4 * P, label: '+5V' },
    { name: 'VRx', x: 0, y: 5 * P },
    { name: 'VRy', x: 0, y: 6 * P },
    { name: 'SW', x: 0, y: 7 * P },
  ];
  static DEFAULTS = { powered: false, pressed: false };

  constructor() {
    super();
    this.x = this.y = 0; // -1 (left, up) … 1 (right, down)
    this.shadowRoot.addEventListener('pointerdown', (e) => {
      // Only while the simulation runs: before that, a drag moves the whole part.
      if (!e.target.closest?.('.stick') || !this.closest('.locked')) return;
      e.preventDefault();
      this.grab(e);
    });
  }

  grab(down) {
    const from = this.local(down);
    let moved = false;
    let timer = setTimeout(() => this.press(true), HOLD);
    const move = (e) => {
      if (e.pointerId !== down.pointerId) return;
      const at = this.local(e);
      const dx = at.x - from.x;
      const dy = at.y - from.y;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      clearTimeout(timer);
      this.tilt(Math.max(-1, Math.min(1, dx / STICK)), Math.max(-1, Math.min(1, dy / STICK)));
    };
    const up = (e) => {
      if (e.pointerId !== down.pointerId) return;
      clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!moved && !this.state.pressed) {
        // a quick tap: long enough for the sketch to see it
        this.press(true);
        timer = setTimeout(() => this.press(false), HOLD);
      } else this.press(false);
      this.tilt(0, 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }
  /** Where the pointer is on the part itself, also when it is turned or zoomed. */
  local(e) {
    const m = this.shadowRoot.querySelector('svg').getScreenCTM();
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  }
  press(pressed) {
    if (this.state.pressed === pressed) return;
    this.state.pressed = pressed;
    this.place();
    this.dispatchEvent(new Event(pressed ? 'button-press' : 'button-release'));
  }
  tilt(x, y) {
    if (x === this.x && y === this.y) return;
    Object.assign(this, { x, y });
    this.place();
    this.dispatchEvent(new CustomEvent('use', { detail: { x, y } }));
  }
  /** Moves the stick without drawing everything again, so a finger on it isn't lost. */
  place() {
    const s = this.shadowRoot.querySelector('.stick');
    s?.setAttribute('transform', this.where());
    s?.classList.toggle('pressed', this.state.pressed);
  }
  where() {
    return `translate(${(this.x * 11).toFixed(1)} ${(this.y * 11).toFixed(1)}) ${this.state.pressed ? `translate(${7.4 * P} ${5 * P}) scale(0.93) translate(${-7.4 * P} ${-5 * P})` : ''}`;
  }

  css() {
    return '.stick { cursor: grab; touch-action: none; }';
  }

  svg({ powered, pressed }) {
    const { W, H } = Joystick;
    const cx = 7.4 * P;
    const cy = 5 * P;
    return `
      <rect x="8" y="1" width="${W - 9}" height="${H - 2}" rx="4" fill="#1b1b1b" stroke="#000"/>
      <circle cx="15" cy="8" r="3" fill="#eef1f4"/><circle cx="${W - 8}" cy="8" r="3" fill="#eef1f4"/>
      <circle cx="15" cy="${H - 8}" r="3" fill="#eef1f4"/><circle cx="${W - 8}" cy="${H - 8}" r="3" fill="#eef1f4"/>
      <text x="${cx + 4}" y="${H - 5}" font-size="5" fill="#fff" text-anchor="middle">JOYSTICK</text>
      ${smdLed(3.4 * P, H - 14, powered, '#ff3b3b')}
      <circle cx="${cx}" cy="${cy}" r="39" fill="#2b2b2b" stroke="#444" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="33" fill="#111"/>
      <g fill="#8a949e">
        <path d="M ${cx - 37.5} ${cy} l 4 -3 v 6 z"/><path d="M ${cx + 37.5} ${cy} l -4 -3 v 6 z"/>
        <path d="M ${cx} ${cy - 37.5} l -3 4 h 6 z"/><path d="M ${cx} ${cy + 37.5} l -3 -4 h 6 z"/>
      </g>
      <g class="stick${pressed ? ' pressed' : ''}" transform="${this.where()}">
        <circle cx="${cx}" cy="${cy}" r="24" fill="#3a3a3a" stroke="#555" stroke-width="1"/>
        <circle cx="${cx}" cy="${cy}" r="18" fill="#2a2a2a" stroke="#4a4a4a" stroke-width="0.8"/>
        <circle cx="${cx}" cy="${cy}" r="11" fill="#333"/>
      </g>
      ${headerPins(Joystick.PINS, 'left')}`;
  }
}

// ---------------------------------------------------------------- Motion sensor (HC-SR501 PIR)

class MotionSensor extends SvgPart {
  static W = 9 * P;
  static H = 9 * P;
  static PINS = [
    { name: 'VCC', x: 3.5 * P, y: 9 * P },
    { name: 'OUT', x: 4.5 * P, y: 9 * P },
    { name: 'GND', x: 5.5 * P, y: 9 * P },
  ];
  static DEFAULTS = { powered: false, motion: false };

  css() {
    return 'svg { cursor: pointer; } @keyframes wave { from { opacity: 0.2; } to { opacity: 1; } } .wave { animation: wave 0.45s infinite alternate; }';
  }

  svg({ motion }) {
    const W = MotionSensor.W;
    const cx = W / 2;
    const cy = 34;
    const cells = [];
    for (let row = -4; row <= 4; row++) {
      for (let col = -4; col <= 4; col++) {
        const x = cx + (col + (row & 1 ? 0.5 : 0)) * 8;
        const y = cy + row * 7;
        if (Math.hypot(x - cx, y - cy) < 26) cells.push(`<circle cx="${x.toFixed(1)}" cy="${y}" r="4"/>`);
      }
    }
    return `
      ${motion ? `<g class="wave" fill="none" stroke="#ff7043" stroke-width="2.4" stroke-linecap="round">
        <path d="M ${cx - 12} -5 q 12 -9 24 0"/><path d="M ${cx - 18} -11 q 18 -13 36 0"/></g>
        <text x="${cx}" y="-22" font-size="7" font-weight="bold" fill="#d84315" text-anchor="middle">MOTION</text>` : ''}
      <rect x="1" y="1" width="${W - 2}" height="${9 * P - 11}" rx="3" fill="#1b6b3a"/>
      <circle cx="6" cy="${9 * P - 17}" r="2.6" fill="#eef1f4"/><circle cx="${W - 6}" cy="${9 * P - 17}" r="2.6" fill="#eef1f4"/>
      <rect x="${cx - 32}" y="2.5" width="64" height="63" rx="3" fill="#e4e9ec" stroke="#c3ccd2"/>
      <circle cx="${cx}" cy="${cy}" r="30" fill="${motion ? '#ffe9e0' : '#f7f9fa'}" stroke="#cfd6db"/>
      <g fill="none" stroke="#d3dadf" stroke-width="0.8">${cells.join('')}</g>
      <ellipse cx="${cx - 9}" cy="${cy - 12}" rx="9" ry="5" fill="#fff" opacity="0.8" transform="rotate(-30 ${cx - 9} ${cy - 12})"/>
      ${headerPins(MotionSensor.PINS)}`;
  }
}

// ---------------------------------------------------------------- OLED display 128 × 64

/** The dots of the top 16 rows, and of the others. */
const OLED_COLORS = { white: ['#eef6ff', '#eef6ff'], blue: ['#58c4ff', '#58c4ff'], two: ['#ffd83d', '#58c4ff'] };

/** Larger than the real module (27 mm), so that its small letters can be read. */
class Oled extends SvgPart {
  static W = 15 * P;
  static H = 13.5 * P;
  static PINS = ['GND', 'VCC', 'SCL', 'SDA'].map((name, i) => ({ name, x: (6 + i) * P, y: 0 }));
  static DEFAULTS = { color: 'white' };

  constructor() {
    super();
    this.screen = document.createElement('canvas');
    Object.assign(this.screen, { width: 512, height: 256 });
    this.small = document.createElement('canvas');
    Object.assign(this.small, { width: 128, height: 64 });
    this.dots = null;
  }
  render() {
    super.render();
    this.shadowRoot.append(this.screen);
    this.paint();
  }
  css() {
    return ':host { position: relative; } canvas { position: absolute; left: 8px; top: 35px; width: 128px; height: 64px; }';
  }
  /** dots: 128 × 64 values, 1 for light; level: how bright, 0 to 1 */
  show(dots, level) {
    this.dots = dots;
    this.level = level;
    this.paint();
  }
  paint() {
    const { screen, small, dots } = this;
    const c = screen.getContext('2d');
    c.clearRect(0, 0, 512, 256);
    if (!dots) return;
    const s = small.getContext('2d');
    const image = s.createImageData(128, 64);
    const px = new Uint32Array(image.data.buffer);
    const [top, rest] = (OLED_COLORS[this.state.color] ?? OLED_COLORS.white).map((hex) => {
      const [r, g, b] = hex.match(/\w\w/g).map((x) => parseInt(x, 16));
      return ((Math.round(this.level * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
    });
    for (let i = 0; i < px.length; i++) if (dots[i]) px[i] = i < 128 * 16 ? top : rest;
    s.putImageData(image, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(small, 0, 0, 512, 256);
  }

  svg() {
    const { W, H } = Oled;
    const holes = [[7, 9], [W - 7, 9], [7, H - 7], [W - 7, H - 7]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#eef1f4" stroke="#d4af37" stroke-width="1.2"/>`);
    return `
      <rect x="0.5" y="2" width="${W - 1}" height="${H - 2.5}" rx="4" fill="#17457c"/>
      ${holes.join('')}
      <rect x="2" y="24" width="${W - 4}" height="86" rx="1.5" fill="#101418"/>
      <rect x="2" y="24" width="${W - 4}" height="80" rx="1.5" fill="#07090b" stroke="#2a3138" stroke-width="0.8"/>
      <rect x="48" y="106" width="48" height="${H - 107}" fill="#2b2f33"/>
      <path d="M 53 108 V ${H - 3} M 59 108 V ${H - 3} M 65 108 V ${H - 3} M 71 108 V ${H - 3} M 77 108 V ${H - 3} M 83 108 V ${H - 3} M 89 108 V ${H - 3}" stroke="#8a6d3b" stroke-width="1.4"/>
      ${headerPins(Oled.PINS, 'up')}`;
  }
}

/**
 * NeoPixels: a strip or a ring of LEDs that each show their own colour.
 * What they get are amounts of light, so half of 255 looks like three quarters as bright, as on the real ones.
 */
class Pixels extends SvgPart {
  static DEFAULTS = { count: 8, ring: false };
  static GLOW = 18; // how far the light shines past the part

  constructor() {
    super();
    this.light = document.createElement('canvas');
    this.colors = null;
  }
  get size() {
    const { count, ring } = this.state;
    return ring ? { W: (count / 2 + 5) * P, H: (count / 2 + 6.5) * P } : { W: (2 * count + 2) * P, H: 5 * P };
  }
  get pinInfo() {
    const { W, H } = this.size;
    const names = this.state.ring ? ['GND', 'VCC', 'DIN', 'DOUT'] : ['VCC', 'DIN', 'GND', 'VCC.2', 'DOUT', 'GND.2'];
    const at = (i) => (this.state.ring ? W / 2 + (i - 1.5) * P : i < 3 ? (i + 1) * P : W - (6 - i) * P);
    return names.map((name, i) => ({ name, label: name.replace('VCC', '5V').replace('DOUT', 'DO').replace('.2', ''), x: at(i), y: H }));
  }
  /** The middle of each LED, and where its number is written. */
  get places() {
    const { count, ring } = this.state;
    const c = this.size.W / 2;
    return Array.from({ length: count }, (_, i) => {
      if (!ring) return { x: (2 * i + 2) * P, y: 13, turn: 0, nx: (2 * i + 2) * P, ny: 26 };
      const a = (i / count) * 2 * Math.PI;
      return { x: c + (c - 10) * Math.sin(a), y: c - (c - 10) * Math.cos(a), turn: (i / count) * 360, nx: c + (c - 23) * Math.sin(a), ny: c - (c - 23) * Math.cos(a) + 1.6 };
    });
  }

  render() {
    super.render();
    const { W, H } = this.size;
    const { GLOW } = Pixels;
    Object.assign(this.light, { width: 2 * (W + 2 * GLOW), height: 2 * (H + 2 * GLOW) });
    this.light.style.cssText = `left:${-GLOW}px;top:${-GLOW}px;width:${W + 2 * GLOW}px;height:${H + 2 * GLOW}px`;
    this.shadowRoot.append(this.light);
    this.paint();
  }
  css() {
    return ':host { position: relative; } canvas { position: absolute; pointer-events: none; }';
  }
  /** colors: three bytes for each LED: red, green, blue */
  show(colors) {
    this.colors = colors;
    this.paint();
  }
  paint() {
    const { colors, light } = this;
    const c = light.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, light.width, light.height);
    if (!colors) return;
    c.setTransform(2, 0, 0, 2, 2 * Pixels.GLOW, 2 * Pixels.GLOW);
    c.globalCompositeOperation = 'lighter';
    const seen = (v) => (v / 255) ** (1 / 2.2);
    this.places.forEach(({ x, y }, i) => {
      const rgb = [...colors.subarray(3 * i, 3 * i + 3)];
      const top = Math.max(...rgb);
      if (!top) return;
      const color = rgb.map((v) => Math.round((255 * seen(v)) / seen(top)));
      const spot = (r, inner, outer) => {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${inner},${seen(top)})`);
        g.addColorStop(0.55, `rgba(${color},${seen(top) * outer})`);
        g.addColorStop(1, `rgba(${color},0)`);
        c.fillStyle = g;
        c.fillRect(x - r, y - r, 2 * r, 2 * r);
      };
      spot(Pixels.GLOW, color, 0.28);
      spot(8, color.map((v) => Math.round(v + (255 - v) * 0.45)), 0.95);
    });
  }

  svg({ count, ring }) {
    const { W, H } = this.size;
    const c = W / 2;
    const board = ring
      ? `<path d="M 0.5 ${c} a ${c - 0.5} ${c - 0.5} 0 1 1 ${W - 1} 0 a ${c - 0.5} ${c - 0.5} 0 1 1 ${1 - W} 0 Z M 19.5 ${c} a ${c - 19.5} ${c - 19.5} 0 1 0 ${W - 39} 0 a ${c - 19.5} ${c - 19.5} 0 1 0 ${39 - W} 0 Z" fill="#17191d"/>
        <rect x="${c - 2.2 * P}" y="${W - 6}" width="${4.4 * P}" height="${H - W - 1}" rx="2" fill="#17191d"/>`
      : `<rect x="0.5" y="1" width="${W - 1}" height="${H - 8}" rx="2.5" fill="#17191d"/>`;
    const leds = this.places.map(({ x, y, turn, nx, ny }, i) => `
      <g transform="translate(${x} ${y}) rotate(${turn})">
        <rect x="-6.5" y="-6.5" width="13" height="13" rx="1" fill="#e7eaed" stroke="#9aa1a8" stroke-width="0.4"/>
        <circle r="5" fill="#5d656e"/><circle r="5" fill="none" stroke="#c9ced3" stroke-width="0.8"/>
        <path d="M -2.6 -1.2 H 1.4 V 1.6 M -1.6 2.2 L 2.4 -2" fill="none" stroke="#8b939b" stroke-width="0.7"/>
      </g>
      ${count > 16 && ring && i % 2 ? '' : `<text x="${nx}" y="${ny}" font-size="4.6" fill="#8f979f" text-anchor="middle">${i}</text>`}`);
    return `${board}${leds.join('')}${headerPins(this.pinInfo)}`;
  }
}

const defs = {
  'sim-pixels': Pixels,
  'sim-breadboard': Breadboard,
  'sim-button-module': ButtonModule,
  'sim-ir-sensor': IRSensor,
  'sim-soil-sensor': SoilSensor,
  'sim-water-sensor': WaterSensor,
  'sim-dht11': DHT11,
  'sim-stepper-driver': StepperDriver,
  'sim-battery-9v': Battery9V,
  'sim-relay': Relay,
  'sim-joystick': Joystick,
  'sim-pir': MotionSensor,
  'sim-oled': Oled,
};
for (const [tag, cls] of Object.entries(defs)) {
  if (!customElements.get(tag)) customElements.define(tag, cls);
}
