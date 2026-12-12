// Finds tidy right-angled paths for the jumper wires of a circuit. Runs in the simulator page.
// Wires keep to a half-hole grid, stay off the parts, and avoid crossing or sharing a line.
const P = 9.6;
const S = P / 2; // grid step

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export function route(wires, boxes, pins, holes, { tries = 40, seed = 1 } = {}) {
  let rnd = seed;
  const random = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);

  const all = boxes.flatMap((b) => [[b.x, b.y], [b.x + b.w, b.y + b.h]]);
  const x0 = Math.min(...all.map((a) => a[0])) - 5 * P, y0 = Math.min(...all.map((a) => a[1])) - 4 * P;
  const W = Math.ceil((Math.max(...all.map((a) => a[0])) + 5 * P - x0) / S), H = Math.ceil((Math.max(...all.map((a) => a[1])) + 6 * P - y0) / S);
  const gx = (x) => Math.round((x - x0) / S), gy = (y) => Math.round((y - y0) / S);

  // What it costs to pass a grid point: free space 1, breadboard a bit more, parts a lot.
  const ground = new Float32Array(W * H).fill(1);
  for (const b of boxes) {
    const m = b.type === 'breadboard' ? 0 : 1;
    for (let y = Math.max(0, gy(b.y) - m); y <= Math.min(H - 1, gy(b.y + b.h) + m); y++) {
      for (let x = Math.max(0, gx(b.x) - m); x <= Math.min(W - 1, gx(b.x + b.w) + m); x++) {
        const i = y * W + x;
        ground[i] = Math.max(ground[i], b.type === 'breadboard' ? 3 : 45);
      }
    }
  }
  for (const p of holes) ground[gy(p.y) * W + gx(p.x)] += 8; // a wire over a hole looks plugged in
  for (const p of pins) ground[gy(p.y) * W + gx(p.x)] += 25; // don't run over another pin

  function path(w, used) {
    const sx = gx(w.a.x), sy = gy(w.a.y), tx = gx(w.b.x), ty = gy(w.b.y);
    const cost = new Float32Array(W * H * 4).fill(Infinity), from = new Int32Array(W * H * 4).fill(-1);
    const buckets = [];
    const push = (f, s) => (buckets[Math.round(f * 2)] ??= []).push(s);
    for (let d = 0; d < 4; d++) { const s = (sy * W + sx) * 4 + d; cost[s] = 0; push(0, s); }
    for (let f = 0; f < buckets.length; f++) {
      const list = buckets[f];
      while (list?.length) {
        const s = list.pop();
        const d = s & 3, i = s >> 2, x = i % W, y = (i - x) / W;
        const est = cost[s] + Math.abs(x - tx) + Math.abs(y - ty);
        if (Math.round(est * 2) < f) continue;
        if (x === tx && y === ty) {
          const out = [];
          for (let k = s; k >= 0; k = from[k]) { const j = k >> 2; out.unshift([j % W, Math.floor(j / W)]); }
          return { cells: out, cost: cost[s] };
        }
        for (let n = 0; n < 4; n++) {
          if (n === (d + 2) % 4) continue;
          const nx = x + DIRS[n][0], ny = y + DIRS[n][1];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx, axis = n & 1;
          let c = nx === tx && ny === ty ? 1 : ground[j];
          if (n !== d && !(x === sx && y === sy)) c += 7;
          const u = used[j];
          if (u) c += u & (1 << axis) ? 400 : u & 4 ? 60 : 28; // same line, a corner, or a crossing
          for (const side of [-1, 1]) { // right beside another wire
            const k = axis ? j + side : j + side * W;
            if (used[k] & (1 << axis)) c += 3;
          }
          const t = j * 4 + n, g = cost[s] + c;
          if (g < cost[t]) { cost[t] = g; from[t] = s; push(g + Math.abs(nx - tx) + Math.abs(ny - ty), t); }
        }
      }
    }
    throw new Error(`no path for ${w.id}`);
  }

  let best = null;
  const length = (w) => Math.abs(w.a.x - w.b.x) + Math.abs(w.a.y - w.b.y);
  let order = [...wires].sort((p, q) => length(p) - length(q));
  for (let t = 0; t < tries; t++) {
    const used = new Uint8Array(W * H);
    const result = {};
    let total = 0;
    for (const w of order) {
      const r = path(w, used);
      total += r.cost;
      result[w.id] = r.cells;
      r.cells.forEach(([x, y], k) => {
        const i = y * W + x;
        const [px, py] = r.cells[k - 1] ?? [x, y], [nx, ny] = r.cells[k + 1] ?? [x, y];
        if (px !== x || nx !== x) used[i] |= 1;
        if (py !== y || ny !== y) used[i] |= 2;
        if ((px !== x || nx !== x) && (py !== y || ny !== y)) used[i] |= 4;
      });
    }
    if (!best || total < best.total) best = { total, result, order: [...order] };
    // Next try: move two wires of the best order somewhere else.
    order = [...best.order];
    for (let k = 0; k < 2; k++) {
      const [w] = order.splice(Math.floor(random() * order.length), 1);
      order.splice(Math.floor(random() * (order.length + 1)), 0, w);
    }
  }

  // Grid cells to bend points; the first and last line up with the exact pin positions.
  const routes = {};
  for (const w of wires) {
    const c = best.result[w.id];
    const bends = c.filter((p, k) => k > 0 && k < c.length - 1 && !((c[k - 1][0] === p[0] && c[k + 1][0] === p[0]) || (c[k - 1][1] === p[1] && c[k + 1][1] === p[1])));
    const pts = bends.map(([x, y]) => [x0 + x * S, y0 + y * S]);
    const line = [[w.a.x, w.a.y], ...pts, [w.b.x, w.b.y]];
    if (pts.length) {
      const upright = (p, q) => p[0] === q[0];
      const firstUp = upright(c[0], bends[0]), lastUp = upright(bends.at(-1), c.at(-1));
      const fix = (p, pin, up) => (up ? (p[0] = pin.x) : (p[1] = pin.y));
      fix(line[1], w.a, firstUp);
      fix(line.at(-2), w.b, lastUp);
      // A single bend touches both ends; more bends shift their whole straight line.
      if (pts.length === 1) fix(line[1], w.b, lastUp);
    }
    routes[w.id] = line.slice(1, -1).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  }
  return { routes, cost: Math.round(best.total) };
}
