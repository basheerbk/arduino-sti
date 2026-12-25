// DC circuit solver (nodal analysis). Good enough for LEDs, resistors, dividers,
// pull-ups, modules and batteries — not a SPICE replacement.
//
// Elements use net indices: { kind, a, b, ... } (see parts/catalog.js), plus:
//   { kind: 'src', p, n, v, r }   ideal-ish source used for Arduino pins / 5V / 3.3V

const LEAK = 1e-9; // tiny conductance from every node to ground keeps the matrix solvable
const LED_RD = 15; // LED dynamic resistance (Ω)
const SWITCH_R = 0.01;
// A relay's coil: it pulls in near its rated voltage and lets go only far below it.
const COIL_R = 70;
const COIL_ON = 3.75;
const COIL_OFF = 1.5;

/**
 * @param count   number of nets
 * @param ground  index of the ground net
 * @param elements list of elements with net indices
 * @returns { v: Float64Array, results: [] } results[i] holds per-element info
 */
export function solve(count, ground, elements) {
  const ledOn = elements.map(() => false);
  const powered = elements.map(() => false);
  const supply = elements.map(() => 0);
  const pulled = elements.map(() => false); // relays: the contact is switched over
  let v = new Float64Array(count);

  for (let iter = 0; iter < 12; iter++) {
    v = linearSolve(count, ground, elements, ledOn, powered, supply, pulled);

    let changed = false;
    elements.forEach((e, i) => {
      if (e.kind === 'led') {
        const vd = v[e.a] - v[e.c];
        const on = ledOn[i] ? vd - e.vf > 0 : vd > e.vf;
        if (on !== ledOn[i]) {
          ledOn[i] = on;
          changed = true;
        }
      } else if (e.kind === 'module') {
        const s = v[e.vcc] - v[e.gnd];
        const on = s >= e.minV;
        if (on !== powered[i] || (on && Math.abs(s - supply[i]) > 0.005)) {
          powered[i] = on;
          supply[i] = s;
          changed = true;
        }
      } else if (e.kind === 'relay') {
        const s = v[e.vcc] - v[e.gnd];
        powered[i] = s >= COIL_OFF;
        const signal = v[e.in] - v[e.gnd];
        const asked = e.activeLow ? signal < s / 2 : signal > 2; // 3.3V from an ESP32 is enough
        const on = asked && s >= (pulled[i] ? COIL_OFF : COIL_ON);
        if (on !== pulled[i]) {
          pulled[i] = on;
          changed = true;
        }
      }
    });
    if (!changed) break;
  }

  const results = elements.map((e, i) => {
    switch (e.kind) {
      case 'led': {
        const current = ledOn[i] ? Math.max(0, (v[e.a] - v[e.c] - e.vf) / LED_RD) : 0;
        return { current };
      }
      case 'load': {
        const vd = Math.abs(v[e.a] - v[e.b]);
        return { on: vd >= e.threshold, voltage: vd };
      }
      case 'module':
        return { powered: powered[i], supply: supply[i] };
      case 'relay':
        return { powered: powered[i], on: pulled[i], weak: powered[i] && !pulled[i] && v[e.vcc] - v[e.gnd] < COIL_ON };
      case 'src':
      case 'vsrc': {
        const current = (e.v - (v[e.p] - v[e.n])) / e.r; // out of the + terminal
        return { current };
      }
      default:
        return null;
    }
  });
  return { v, results };
}

function linearSolve(n, ground, elements, ledOn, powered, supply, pulled) {
  const G = Array.from({ length: n }, () => new Float64Array(n));
  const I = new Float64Array(n);

  const conduct = (a, b, g) => {
    G[a][a] += g;
    G[b][b] += g;
    G[a][b] -= g;
    G[b][a] -= g;
  };
  // Source of voltage `volts` (p relative to n) with internal resistance r (Norton equivalent)
  const source = (p, nn, volts, r) => {
    const g = 1 / r;
    conduct(p, nn, g);
    I[p] += volts * g;
    I[nn] -= volts * g;
  };

  for (let i = 0; i < n; i++) G[i][i] += LEAK;

  elements.forEach((e, i) => {
    switch (e.kind) {
      case 'res':
        conduct(e.a, e.b, 1 / e.r);
        break;
      case 'switch':
        if (e.closed) conduct(e.a, e.b, 1 / SWITCH_R);
        break;
      case 'load':
        conduct(e.a, e.b, 1 / e.r);
        break;
      case 'led':
        if (ledOn[i]) source(e.a, e.c, e.vf, LED_RD);
        break;
      case 'src':
      case 'vsrc':
        source(e.p, e.n, e.v, e.r);
        break;
      case 'module':
        if (!powered[i]) break;
        for (const o of e.outputs) {
          const high = Math.min(o.volts ?? Infinity, supply[i]);
          const volts = o.analog !== undefined ? o.analog * supply[i] : o.digital ? high : 0;
          source(o.net, e.gnd, volts, o.analog !== undefined ? 1000 : 100);
        }
        break;
      case 'relay':
        // an open input stays off: it is pulled to the side that means "off"
        conduct(e.in, e.activeLow ? e.vcc : e.gnd, 1 / 10000);
        if (pulled[i]) conduct(e.vcc, e.gnd, 1 / COIL_R);
        conduct(e.com, pulled[i] ? e.no : e.nc, 1 / SWITCH_R);
        break;
    }
  });

  // Ground: V = 0
  G[ground].fill(0);
  G[ground][ground] = 1;
  I[ground] = 0;

  return gauss(G, I, n);
}

function gauss(A, b, n) {
  for (let col = 0; col < n; col++) {
    let piv = col;
    let max = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r][col]);
      if (val > max) {
        max = val;
        piv = r;
      }
    }
    if (max < 1e-18) continue;
    if (piv !== col) {
      [A[piv], A[col]] = [A[col], A[piv]];
      [b[piv], b[col]] = [b[col], b[piv]];
    }
    const rowC = A[col];
    const inv = 1 / rowC[col];
    for (let r = col + 1; r < n; r++) {
      const row = A[r];
      const f = row[col] * inv;
      if (f === 0) continue;
      for (let k = col; k < n; k++) row[k] -= f * rowC[k];
      b[r] -= f * b[col];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    const row = A[r];
    for (let k = r + 1; k < n; k++) s -= row[k] * x[k];
    x[r] = Math.abs(row[r]) < 1e-18 ? 0 : s / row[r];
  }
  return x;
}
