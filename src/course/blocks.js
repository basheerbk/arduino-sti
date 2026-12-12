// The parts used from class 8 on. Each block knows how to wire itself, how to explain that in the
// app (steps) and on the printed handout (hand), and what to list under "You need" (card).
// One description, so the circuit, the lesson and the handout always agree.
//
// Plain data and text only (no DOM), because scripts/make-handout.mjs reads it in Node too.
// Positions are in breadboard units (0.1"). `col` is the breadboard column of the part's first leg.

const RED = '#e53935', BLACK = '#212121', BLUE = '#1e88e5', GREEN = '#43a047', YELLOW = '#fdd835', ORANGE = '#fb8c00', PURPLE = '#8e24aa';
/** Part name inside a sentence: "Button module" -> "button module", but "LCD" stays. */
const low = (name) => (/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
const pinName = (p) => (/^\d+$/.test(String(p)) ? `pin ${p}` : p);

/** A module whose legs plug into row f: legs = [[leg, what it is, where it goes]] from left to right. */
const plugged = ({ type, first, name, card, legs, colours = {} }) => ({
  card: () => [type, card ?? name],
  pins: (o) => legs.filter((l) => l[2] === 'pin').map(([leg], i) => `${name}${legs.filter((l) => l[2] === 'pin').length > 1 ? ` ${leg}` : ''} → ${pinName([o.pin].flat()[i])}`),
  build(b, o) {
    b.plug(type, type, first, `f${o.col}`);
    let n = 0;
    legs.forEach(([leg, , to], i) => {
      const hole = `bb:j${o.col + i}`;
      if (to === '+') b.wire(`${type}-5v`, hole, `bb:bp${o.col + i}`, RED);
      else if (to === '-') b.wire(`${type}-gnd`, hole, `bb:bn${o.col + i}`, BLACK);
      else b.wire(`${type}-${leg}`, hole, `uno:${[o.pin].flat()[n++]}`, colours[leg] ?? GREEN);
    });
  },
  text(o) {
    const at = (i) => o.col + i;
    const holes = legs.map(([, label], i) => `${label} in f${at(i)}`);
    let n = 0;
    const to = legs.map(([, , t], i) => `j${at(i)} to ${t === '+' ? '(+)' : t === '-' ? '(–)' : `<b>${pinName([o.pin].flat()[n++])}</b>`}`);
    const join = (l) => `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
    return [`Plug in the ${low(name)}: ${join(holes)}.`, `Connect ${join(to)}.`];
  },
  steps(o) {
    const [put, wires] = this.text(o);
    return [
      { title: `Add the ${low(name)}`, text: put, parts: [type] },
      { title: `${name} wires`, text: wires, wires: legs.map(([leg, , to]) => `${type}-${to === '+' ? '5v' : to === '-' ? 'gnd' : leg}`) },
    ];
  },
});

/** A module beside the board, joined with jumper wires: legs = [[leg, what it is, to, colour]]. */
const beside = ({ type, name, card, at, rail, where, legs }) => ({
  card: () => [type, card ?? name],
  target: (o, to) => (to === 'pin' ? o.pin : to === '+' ? `bb:bp${rail}` : to === '-' ? `bb:bn${rail}` : to),
  pins: (o) => legs.filter((l) => !['+', '-'].includes(l[2])).map(([, label, to]) => `${name} ${label} → ${pinName(to === 'pin' ? o.pin : to)}`),
  build(b, o) {
    b.place(type, type, ...(o.at ?? at));
    for (const [leg, , to, colour] of legs) {
      const t = this.target(o, to);
      b.wire(`${type}-${leg}`, `${type}:${leg}`, String(t).startsWith('bb:') ? t : `uno:${t}`, colour);
    }
  },
  text(o) {
    const to = legs.map(([, label, t]) => `${label} to ${t === '+' ? '(+)' : t === '-' ? '(–)' : `<b>${pinName(t === 'pin' ? o.pin : t)}</b>`}`);
    return [`Place the ${low(name)} ${where}.`, `Connect ${to.slice(0, -1).join(', ')} and ${to.at(-1)}.`];
  },
  steps(o) {
    const [put, wires] = this.text(o);
    return [
      { title: `Add the ${low(name)}`, text: put, parts: [type] },
      { title: `${name} wires`, text: wires, wires: legs.map(([leg]) => `${type}-${leg}`) },
    ];
  },
});

export const BLOCKS = {
  power: {
    card: () => null,
    pins: () => [],
    build(b) {
      b.wire('5v', 'uno:5V', 'bb:bp1', RED);
      b.wire('gnd', 'uno:GND.1', 'bb:bn2', BLACK);
    },
    text: () => ['Run a red wire from <b>5V</b> to the (+) rail and a black wire from <b>GND</b> to the (–) rail.'],
    steps: () => [{ title: 'Power the rails', text: 'Red wire from 5V to the (+) rail, black wire from GND to the (–) rail. Every part shares these two rails.', wires: ['5v', 'gnd'] }],
  },

  led: {
    card: (o) => [[`led:${o.color ?? 'red'}`, 'LED'], ['resistor:220', '220 Ω resistor']],
    pins: (o) => [`LED → pin ${o.pin}`],
    build(b, o) {
      b.plug('led', 'led', 'A', 'f18', { color: o.color ?? 'red' });
      b.plug('resistor', 'resistor', '1', 'g11', { value: '220' });
      b.wire('led-gnd', 'bb:j11', 'bb:bn11', BLACK);
      b.wire('led-pin', 'bb:j18', `uno:${o.pin}`, ORANGE);
    },
    text: (o) => ['Put the LED’s long leg in f18 and its short leg in f17. Put the 220 Ω resistor from g11 to g17.', `Black wire from j11 to (–), and j18 to <b>pin ${o.pin}</b>.`],
    steps(o) {
      const [put, wires] = this.text(o);
      return [
        { title: 'Add the LED and resistor', text: put, parts: ['led', 'resistor'] },
        { title: 'LED wires', text: wires, wires: ['led-gnd', 'led-pin'] },
      ];
    },
  },

  pot: plugged({ type: 'pot', first: 'GND', name: 'Potentiometer', legs: [['GND', 'left leg', '-'], ['SIG', 'middle leg', 'pin'], ['VCC', 'right leg', '+']] }),
  button: plugged({ type: 'buttonModule', first: 'OUT', name: 'Button module', legs: [['OUT', 'S', 'pin'], ['VCC', '+', '+'], ['GND', '–', '-']] }),
  buzzer: plugged({ type: 'buzzer', first: '1', name: 'Buzzer', card: 'Passive buzzer', legs: [['1', 'one leg', '-'], ['2', 'the other', 'pin']], colours: { 2: PURPLE } }),
  ir: plugged({ type: 'irSensor', first: 'VCC', name: 'IR sensor', legs: [['VCC', 'VCC', '+'], ['GND', 'GND', '-'], ['OUT', 'OUT', 'pin']] }),
  ultrasonic: plugged({ type: 'ultrasonic', first: 'VCC', name: 'Ultrasonic sensor', legs: [['VCC', 'VCC', '+'], ['TRIG', 'Trig', 'pin'], ['ECHO', 'Echo', 'pin'], ['GND', 'GND', '-']], colours: { TRIG: ORANGE, ECHO: BLUE } }),
  dht: plugged({ type: 'dht11', first: 'DATA', name: 'DHT11', legs: [['DATA', 'S', 'pin'], ['VCC', '+', '+'], ['GND', '–', '-']] }),

  lcd: beside({ type: 'lcd', name: 'LCD', card: 'LCD 16×2 (I2C)', at: [68, 35], rail: 29, where: 'to the right of the Arduino', legs: [['GND', 'GND', '-', BLACK], ['VCC', 'VCC', '+', RED], ['SDA', 'SDA', 'A4', BLUE], ['SCL', 'SCL', 'A5', YELLOW]] }),
  // Without a breadboard: straight to the Arduino.
  lcdOnly: {
    ...beside({ type: 'lcd', name: 'LCD', card: 'LCD 16×2 (I2C)', at: [68, 33], where: 'to the right of the Arduino', legs: [['GND', 'GND', 'GND', BLACK], ['VCC', 'VCC', '5V', RED], ['SDA', 'SDA', 'A4', BLUE], ['SCL', 'SCL', 'A5', YELLOW]] }),
    target: (o, to) => (to === 'GND' ? 'GND.3' : to),
  },
  servo: beside({ type: 'servo', name: 'Servo', card: 'Servo motor', at: [68, 6], rail: 28, where: 'to the right of the breadboard', legs: [['GND', 'brown', '-', BLACK], ['V+', 'red', '+', RED], ['PWM', 'orange', 'pin', ORANGE]] }),
  sound: beside({ type: 'sound', name: 'Sound sensor', at: [68, 12], rail: 29, where: 'to the right of the breadboard', legs: [['GND', 'G', '-', BLACK], ['VCC', '+', '+', RED], ['DOUT', 'DO', 'pin', GREEN]] }),
  ldr: beside({ type: 'ldr', name: 'LDR module', at: [6, 34], rail: 3, where: 'to the left of the Arduino', legs: [['VCC', 'VCC', '+', RED], ['GND', 'GND', '-', BLACK], ['AO', 'AO', 'pin', GREEN]] }),
  soil: beside({ type: 'soil', name: 'Soil sensor', card: 'Soil moisture sensor', at: [18, 35], rail: 4, where: 'to the left of the Arduino', legs: [['VCC', 'VCC', '7', ORANGE], ['GND', 'GND', '-', BLACK], ['AO', 'AO', 'pin', GREEN]] }),
  water: beside({ type: 'water', name: 'Water sensor', card: 'Water level sensor', at: [18, 35], rail: 4, where: 'to the left of the Arduino', legs: [['VCC', '+', '+', RED], ['GND', '–', '-', BLACK], ['S', 'S', 'pin', GREEN]] }),

  stepper: {
    card: () => ['stepper', 'Stepper + driver'],
    pins: () => ['Stepper IN1–IN4 → pins 8, 9, 10, 11'],
    build(b) {
      b.place('stepper', 'stepper', 68, 7);
      b.wire('stepper-VCC', 'stepper:VCC', 'bb:bp28', RED);
      b.wire('stepper-GND', 'stepper:GND', 'bb:bn28', BLACK);
      [['IN1', 8, BLUE], ['IN2', 9, PURPLE], ['IN3', 10, YELLOW], ['IN4', 11, ORANGE]].forEach(([leg, pin, c]) => b.wire(`stepper-${leg}`, `stepper:${leg}`, `uno:${pin}`, c));
    },
    text: () => ['Place the stepper and its driver board to the right of the breadboard. Connect + to (+) and – to (–).', 'IN1 to <b>pin 8</b>, IN2 to <b>pin 9</b>, IN3 to <b>pin 10</b> and IN4 to <b>pin 11</b>.'],
    steps() {
      const [put, wires] = this.text();
      return [
        { title: 'Add the stepper and driver', text: put, parts: ['stepper'], wires: ['stepper-VCC', 'stepper-GND'] },
        { title: 'Driver wires', text: wires, wires: ['stepper-IN1', 'stepper-IN2', 'stepper-IN3', 'stepper-IN4'] },
      ];
    },
  },

  battery: {
    card: () => ['battery', '9V battery'],
    pins: () => ['9V battery + → Vin'],
    build(b) {
      b.place('battery', 'battery', 68, 53);
      b.wire('battery-gnd', 'battery:-', 'uno:GND.3', BLACK);
      b.wire('battery-vin', 'battery:+', 'uno:VIN', RED);
    },
    text: () => ['Last of all, connect the battery: – to <b>GND</b> and + to <b>Vin</b>. Never connect 9V to the 5V pin.'],
    steps() {
      return [{ title: 'Add the battery', text: this.text()[0], parts: ['battery'], wires: ['battery-gnd', 'battery-vin'] }];
    },
  },
};

/** Lines up the comments that follow code; comments on their own line stay where they are. */
export function tidy(code) {
  const rows = code.trim().split('\n').map((l) => /^(\s*[^\s/].*?)\s*\/\/ ?(.*)$/.exec(l) ?? [l]);
  const w = Math.max(0, ...rows.filter((r) => r[2]).map((r) => r[1].length)) + 2;
  return `${rows.map((r) => (r[2] ? `${r[1].padEnd(w)}// ${r[2]}` : r[0])).join('\n')}\n`;
}

const each = (spec) => spec.blocks.map(([name, options = {}]) => [BLOCKS[name], options]);
const plain = (t) => t.replace(/<[^>]+>/g, '');
export const usesBoard = (spec) => spec.blocks.some(([name]) => name === 'power');

/** Adds every block of a lesson to the builder. */
export const buildAll = (b, spec) => each(spec).forEach(([block, o]) => block.build(b, o));
export const wiringSteps = (spec) => each(spec).flatMap(([block, o]) => block.steps(o)).map((s) => ({ ...s, text: plain(s.text) }));
export const pinList = (spec) => each(spec).flatMap(([block, o]) => block.pins(o));
export const handSteps = (spec) => each(spec).map(([block, o]) => block.text(o).join(' '));

/** [picture, name] of everything the learner needs. */
export function cards(spec) {
  const list = [['uno', 'Arduino Uno + USB cable']];
  if (usesBoard(spec)) list.push(['breadboard', 'Breadboard']);
  for (const [block, o] of each(spec)) {
    const c = block.card(o);
    if (c) list.push(...(Array.isArray(c[0]) ? c : [c]));
  }
  let wires = 0;
  buildAll({ plug() {}, place() {}, wire: () => wires++ }, spec);
  if (wires) list.push([wires === 2 ? 'wires:2' : 'wires', `${wires} jumper wires`]);
  return list;
}
