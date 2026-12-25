// npm test: checks the sketch translator (cpp/) and the virtual board, without a browser.
// What a sketch should print was compared with the real Arduino compiler and a real board's rules.
import { readFileSync } from 'node:fs';
import { parseAst } from 'vite';
import { setBoard, BOARDS } from '../boards.js';
import { compile } from './cpp/compile.js';
import { VirtualUno } from './runtime.js';
import { LIBS } from './libraries.js';
import { DEVICES, I2CBus, InfraredBus } from '../sim/devices.js';
import { MORE } from '../course/more-lessons.js';
import { MODULE_1_CODE } from '../course/module-1-code.js';

let checks = 0;
const wrong = [];
const check = (name, ok, why = '') => {
  checks++;
  if (!ok) wrong.push(`${name}${why && `\n    ${why}`}`);
};
const failed = (p) => p.errors.map((e) => `${e.file ? `${e.file}:` : ''}${e.line}: ${e.message}`).join(' | ');
const show = (s) => JSON.stringify(s.length > 400 ? `${s.slice(0, 400)}…` : s);

/** Runs a sketch for ms milliseconds of its own time → what it printed. act(mcu, ms) plays the circuit. */
function play(board, code, { tabs, ms = 100, act, start } = {}) {
  setBoard(board);
  const p = compile(code, tabs);
  if (!p.ok) return `refused: ${failed(p)}`;
  const mcu = new VirtualUno(p, LIBS, BOARDS[board]);
  let out = '';
  mcu.onSerial = (t) => (out += t);
  mcu.onError = (e) => (out += `stopped: ${e.file ? `${e.file}:` : ''}${e.line}: ${e.message}`);
  mcu.env = { sensor: () => null };
  mcu.i2c = { transmit: () => true, read: () => [] };
  start?.(mcu);
  for (let t = 0; t < ms; t += 5) {
    act?.(mcu, t);
    mcu.run(5 * 16000);
  }
  return out.replace(/\r/g, '');
}
const sketch = (top, setup, loop = '') => `${top}\nvoid setup() { Serial.begin(115200); ${setup} }\nvoid loop() { ${loop} }\n`;

/** The same sketch prints this. want: a text, or { uno, esp32 } where the boards differ. */
function prints(name, want, top, setup, { loop, ...how } = {}) {
  for (const board of ['uno', 'esp32']) {
    const text = typeof want === 'string' ? want : want[board];
    if (text === undefined) continue;
    const got = play(board, sketch(top, setup, loop), how);
    check(`${board}: ${name}`, got === text, `printed ${show(got)}\n    instead of ${show(text)}`);
  }
}
function refuses(name, code, line, says, { board = 'uno', tabs, file = null } = {}) {
  setBoard(board);
  const p = compile(code, tabs);
  const e = p.errors?.[0];
  check(`refuses ${name}`, !p.ok && says.test(e.message) && e.line === line && e.file === file, p.ok ? 'it was accepted' : failed(p));
}

// ---------------------------------------------------------------- the lessons and the examples

const lessons = Object.entries(MODULE_1_CODE).concat(...Object.entries(MORE).map(([id, l]) => [[id, l.code], [`${id}, first sketch`, l.first]]));
for (const [id, code] of lessons) {
  if (typeof code !== 'string') continue;
  const out = play('uno', code, { ms: 1500 });
  check(`lesson ${id}`, !/refused:|stopped:/.test(out), out.slice(-200));
}
// projects.js needs a browser to place the parts, so the sketches are read from its text.
const projects = readFileSync(new URL('../projects.js', import.meta.url), 'utf8');
const examples = [...projects.matchAll(/^  (.+): \(\) => \{\r?\n    const b = new Builder\((?:'(\w+)')?\);[^]*?b\.done\((`(?:\\.|[^`\\])*`)\)/gm)];
check('all examples are found', examples.length === projects.split('b.done(').length - 1, `${examples.length}`);
for (const [, name, board = 'uno', text] of examples) {
  const out = play(board, new Function(`return ${text}`)(), { ms: 1500 });
  check(`example ${name}`, !/refused:|stopped:/.test(out), out.slice(-200));
}

// ---------------------------------------------------------------- numbers and texts

prints('whole numbers wrap round', { uno: '-32768\n-25536\n255\n', esp32: '32768\n40000\n255\n' }, 'int a = 32767; int b = 200; byte c = 0;', 'a++; c--; Serial.println(a); Serial.println(b * b); Serial.println(c);');
prints('division', '2\n2.50\n-2\n1\n', '', 'Serial.println(5 / 2); Serial.println(5 / 2.0); Serial.println(-5 / 2); Serial.println(5 % 2);');
// all pairs of types, against exact numbers
const KINDS = { int8_t: [8, true], uint8_t: [8, false], int16_t: [16, true], uint16_t: [16, false], int32_t: [32, true], uint32_t: [32, false] };
const SUMS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b, '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b };
const fit = (v, [bits, signed]) => (signed ? BigInt.asIntN(bits, v) : BigInt.asUintN(bits, v));
for (const board of ['uno', 'esp32']) {
  const int = [board === 'uno' ? 16 : 32, true];
  /** The type that C++ does the sum in. */
  const common = (...types) => {
    const [a, b] = types.map((t) => (t[0] < int[0] ? int : t));
    return a[0] === b[0] ? [a[0], a[1] && b[1]] : a[0] > b[0] ? a : b;
  };
  for (const ta in KINDS) {
    for (const tb in KINDS) {
      const [lines, want] = [[], []];
      for (const pair of [[200n, 3n], [-1n, 40000n], [3000000000n, 2863311530n], [-32768n, 77n], [65535n, -5n]]) {
        const [a, b] = [fit(pair[0], KINDS[ta]), fit(pair[1], KINDS[tb])];
        const type = common(KINDS[ta], KINDS[tb]);
        for (const op in SUMS) {
          const [p, q] = [fit(a, type), fit(b, type)];
          if (!q && '/%'.includes(op)) continue;
          const sum = SUMS[op](p, q);
          if (type[1] && fit(sum, type) !== sum) continue; // too big for a type with a sign: C++ doesn't say what comes out
          const c = (v, t) => (KINDS[t][1] ? `${v < 0n ? `-${-v}` : v}L` : `${v}UL`);
          lines.push(`a = ${c(a, ta)}; b = ${c(b, tb)}; Serial.println(a ${op} b);`, `c = a; c ${op}= b; Serial.println((long)c);`);
          want.push(fit(sum, type), fit(fit(fit(sum, type), KINDS[ta]), [32, true]));
        }
      }
      const got = play(board, `${ta} a, c;\n${tb} b;\nvoid setup() {\n  Serial.begin(2000000);\n${lines.join('\n')}\n}\nvoid loop() {}\n`).split('\n');
      const at = want.findIndex((v, i) => got[i] !== String(v));
      check(`${board}: sums of ${ta} and ${tb}`, at < 0, `${lines[at]} printed ${got[at]} instead of ${want[at]}`);
    }
  }
}
prints('decimals', '3.14\n3.1416\n0.33\n1000000.00\n', 'float f = 3.14159;', 'Serial.println(f); Serial.println(f, 4); Serial.println(1.0 / 3); Serial.println(1e6);');
prints('bases', '1010\nFF\n17\n65\nA\n', '', "Serial.println(10, BIN); Serial.println(255, HEX); Serial.println(15, OCT); Serial.println('A' + 0); Serial.println('A');");
prints('bits', '4\n1\n12\n240\n', 'byte b = 0;', 'bitSet(b, 2); Serial.println(b); Serial.println(bitRead(b, 2)); Serial.println(b | 8); Serial.println((byte)~0x0F);');
prints('map, constrain, min and max', '127\n10\n3\n7\n', '', 'Serial.println(map(512, 0, 1023, 0, 255)); Serial.println(constrain(50, 0, 10)); Serial.println(min(3, 7)); Serial.println(max(3, 7));');
prints('String', 'Temp: 25.50 C\n14\nEMP\n6\n42\n', 'String s = "Temp: ";', 's += 25.5; s += " C"; Serial.println(s); Serial.println(s.length() + 1); s.toUpperCase(); Serial.println(s.substring(1, 4)); Serial.println(s.indexOf("25")); Serial.println(String("41").toInt() + 1);');
prints('char arrays', 'hello\n5\nhey\n1\nn=007\n', 'char t[10] = "hello"; char u[20];', 'Serial.println(t); Serial.println(strlen(t)); strcpy(t, "hey"); Serial.println(t); Serial.println(strcmp(t, "hey") == 0); sprintf(u, "n=%03d", 7); Serial.println(u);');
prints('PROGMEM and F()', '20\nflash\n', 'const byte table[] PROGMEM = {10, 20, 30};', 'Serial.println(pgm_read_byte(&table[1])); Serial.println(F("flash"));');

// ---------------------------------------------------------------- the language

prints('struct', '3 4\n9 4\n3\n', 'struct Point { int x; int y; }; Point a = {3, 4}; Point b;', 'b = a; b.x = 9; Serial.print(a.x); Serial.print(" "); Serial.println(a.y); Serial.print(b.x); Serial.print(" "); Serial.println(b.y); Point *p = &a; Serial.println(p->x);');
prints('class', '2\n1\n0\n', 'class Counter { public: Counter(int start) : n(start) {} int next() { return n--; } private: int n; }; Counter c(2);', 'Serial.println(c.next()); Serial.println(c.next()); Serial.println(c.next());');
prints('inheritance and virtual functions', 'circle\nshape\n', 'class Shape { public: virtual const char *name() { return "shape"; } }; class Circle : public Shape { public: const char *name() override { return "circle"; } }; Circle c; Shape s; Shape *all[] = {&c, &s};', 'for (Shape *x : all) Serial.println(x->name());');
prints('constructors and destructors', '+a+b-b-a\n', 'struct T { char c; T(char c) : c(c) { Serial.print(\'+\'); Serial.print(c); } ~T() { Serial.print(\'-\'); Serial.print(c); } };', "{ T a('a'); T b('b'); } Serial.println();");
prints('pointers', '20\n30\n99\n2\n', 'int a[] = {10, 20, 30}; int *p = a;', 'p++; Serial.println(*p); Serial.println(p[1]); *p = 99; Serial.println(a[1]); Serial.println(&a[2] - a);');
prints('references', '7 3\n', 'void swap(int &a, int &b) { int t = a; a = b; b = t; } int x = 3, y = 7;', 'swap(x, y); Serial.print(x); Serial.print(" "); Serial.println(y);');
prints('templates', '5\n2.50\n12\n4\n', 'template <typename T> T big(T a, T b) { return a > b ? a : b; } template <int N> int times(int a) { return a * N; } template <typename T, int N> struct Box { T all[N]; int size() { return N; } }; Box<int, 4> box;', 'Serial.println(big(5, 2)); Serial.println(big(2.5, 1.0)); Serial.println(times<3>(4)); Serial.println(box.size());');
prints('operators', '4 6\n1\n', 'struct V { int x, y; V operator+(const V &o) const { return {x + o.x, y + o.y}; } bool operator==(const V &o) const { return x == o.x && y == o.y; } };', 'V a = {1, 2}, b = {3, 4}, c = a + b; Serial.print(c.x); Serial.print(" "); Serial.println(c.y); Serial.println(c == V{4, 6});');
prints('lambdas and function pointers', '6\n9\n', 'int twice(int a) { return a * 2; } int use(int (*f)(int), int a) { return f(a); }', 'Serial.println(use(twice, 3)); Serial.println(use([](int a) { return a * a; }, 3));');
prints('std::function', { esp32: '15\n' }, '#include <functional>\nstd::function<int(int)> f;', 'int add = 5; f = [add](int a) { return a + add; }; Serial.println(f(10));');
prints('enum, switch and do while', 'busy\n3\n', 'enum class State { Idle, Busy }; State s = State::Busy;', 'switch (s) { case State::Idle: Serial.println("idle"); break; case State::Busy: Serial.println("busy"); } int n = 0; do n++; while (n < 3); Serial.println(n);');
prints('two-dimensional arrays', '6\n21\n', 'int g[2][3] = {{1, 2, 3}, {4, 5, 6}}; int sum(int a[][3], int rows) { int s = 0; for (int i = 0; i < rows; i++) for (int j = 0; j < 3; j++) s += a[i][j]; return s; }', 'Serial.println(g[1][2]); Serial.println(sum(g, 2));');
prints('sizes', { uno: '2 4 4 6\n', esp32: '4 4 8 12\n' }, 'struct S { int a[3]; };', 'Serial.print(sizeof(int)); Serial.print(" "); Serial.print(sizeof(long)); Serial.print(" "); Serial.print(sizeof(double)); Serial.print(" "); Serial.println(sizeof(S));');
prints('macros', '9\n10\nx+1\n', '#define SQUARE(a) ((a) * (a))\n#define NAME(a) #a\n#define JOIN(a, b) a##b\n#if SQUARE(2) == 4\nint JOIN(va, lue) = 10;\n#endif', 'Serial.println(SQUARE(1 + 2)); Serial.println(value); Serial.println(NAME(x+1));');
prints('an array of structs as a pointer', '3 5 9 6\n', 'struct P { int x; float y; }; P a[] = {{1, 2}, {3, 4}, {5, 6}}; int last(const P *p, int n) { return p[n - 1].x; } void put(P p[]) { p[0].x = 9; }',
  'P *q = a; q++; Serial.print(q->x); Serial.print(" "); Serial.print(last(a, 3)); put(a); Serial.print(" "); Serial.print(a[0].x); Serial.print(" "); Serial.println((int)(&a[2])->y);');
prints('an array of objects inside a class', '2 7\n', 'class K { public: K(int v = 7) : v(v) {} int v; }; class B { public: K k[3]; B() { k[0].v = 2; } }; B b;', 'Serial.print(b.k[0].v); Serial.print(" "); Serial.println(b.k[2].v);');
prints('a class that inherits from Print', 'HI 42\nIN\nAB\n7\n', `class Up : public Print { public: int n = 0; size_t write(uint8_t c) override { n++; return Serial.write(toupper(c)); } using Print::write; void in() { println("in"); } };
  Up up; void show(Print &p) { p.write("ab"); }`, 'up.print("hi "); up.println(42); int n = up.n; up.in(); show(up); Serial.println(); Serial.println(n);');
prints('the address of Wire', '1 0\n', '#include <Wire.h>\nTwoWire *w = &Wire; bool there(TwoWire *t, byte a) { t->beginTransmission(a); return t->endTransmission() == 0; }', 'w->begin(); Serial.print(there(w, 60)); Serial.print(" "); Serial.println(w == nullptr);');
prints('other tabs', '262\n5\n', '#include "pitches.h"\n#include "sum.h"', 'Serial.println(NOTE_C4); Serial.println(sum(2, 3));', { tabs: { 'pitches.h': '#pragma once\n#define NOTE_C4 262\n', 'sum.h': 'int sum(int a, int b);\n', 'sum.cpp': '#include "sum.h"\nint sum(int a, int b) { return a + b; }\n' } });

// ---------------------------------------------------------------- the board

prints('time', '0 5 105\n', '', 'Serial.print(millis()); delay(5); Serial.print(" "); Serial.print(millis()); delay(100); Serial.print(" "); Serial.println(millis());', { ms: 200 });
prints('EEPROM', { uno: '7\n1234\n' }, '#include <EEPROM.h>', 'EEPROM.write(0, 7); EEPROM.put(2, 1234); int v; EEPROM.get(2, v); Serial.println(EEPROM.read(0)); Serial.println(v);');
prints('Preferences', { esp32: '41\n42\n' }, '#include <Preferences.h>\nPreferences p;', 'p.begin("test"); p.clear(); Serial.println(p.getInt("n", 41)); p.putInt("n", 42); Serial.println(p.getInt("n", 0)); p.end();');
prints('printf', { esp32: 'n=5 t=2.50 ok\n' }, '', 'Serial.printf("n=%d t=%.2f %s\\n", 5, 2.5, "ok");');
prints('interrupts', '1\n2\n', 'volatile int n = 0; int last = 0; void hit() { n++; }', 'pinMode(2, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(2), hit, FALLING);', { loop: 'if (n != last) { last = n; Serial.println(n); }', ms: 100, act: (m, t) => m.setInput(2, t % 40 < 20 ? 1 : 0) });
prints('tasks and a queue', { esp32: 'got 1\ngot 2\ngot 3\n' }, 'QueueHandle_t q; void make(void *p) { for (int i = 1; i <= 3; i++) { xQueueSend(q, &i, portMAX_DELAY); vTaskDelay(pdMS_TO_TICKS(10)); } vTaskDelete(NULL); }', 'q = xQueueCreate(2, sizeof(int)); xTaskCreate(make, "make", 2048, NULL, 1, NULL);', { loop: 'int v; if (xQueueReceive(q, &v, portMAX_DELAY)) Serial.printf("got %d\\n", v);' });
prints('deep sleep', { esp32: 'boot 1\nboot 2\nboot 3\n' }, 'RTC_DATA_ATTR int boots = 0;', 'Serial.printf("boot %d\\n", ++boots); esp_sleep_enable_timer_wakeup(200000); esp_deep_sleep_start();', { ms: 1200 });

// ---------------------------------------------------------------- pins

/** Runs a sketch and looks at a pin every 20 µs → how long it was HIGH (0 to 1), and how often it went up. */
function watch(code, pin, ms = 100) {
  setBoard('uno');
  const mcu = new VirtualUno(compile(code), LIBS, BOARDS.uno);
  let [high, ups, was, n] = [0, 0, 0, 0];
  for (let t = 0; t < ms * 1000; t += 20) {
    mcu.run(20 * 16);
    const on = mcu.pinState(pin) === 1;
    n++;
    high += on;
    ups += on && !was;
    was = on;
  }
  return { duty: high / n, ups };
}
const pwm = watch('void setup() { pinMode(9, OUTPUT); }\nvoid loop() { analogWrite(9, 64); }', 9);
check('analogWrite() in every loop', Math.abs(pwm.duty - 0.25) < 0.02, `HIGH for ${(pwm.duty * 100).toFixed(1)}% instead of 25%`);
const beep = watch('void setup() {}\nvoid loop() { tone(8, 500); }', 8);
check('tone() in every loop', Math.abs(beep.ups - 50) <= 1, `${beep.ups} waves instead of 50`);

// ---------------------------------------------------------------- libraries that are C++ text

/** An OLED on I2C. Gives back its dots as rows of text, and what else a check may need. */
function oled(board, setup, { address = 0x3c, top = '', ms = 300, size = '128, 64' } = {}) {
  let [device, bus, dots] = [null, null, null];
  const code = `#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(${size}, &Wire, -1);\n${top}\nvoid setup() {\n  Serial.begin(115200);
    if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) { Serial.println("no memory"); while (true); }\n  display.clearDisplay(); display.setTextColor(WHITE);\n  ${setup}\n}\nvoid loop() {}\n`;
  const out = play(board, code, {
    ms,
    start(mcu) {
      const engine = { mcu, board: BOARDS[board], cycles: 0, isPowered: () => true };
      bus = engine.i2c = mcu.i2c = new I2CBus(engine);
      const at = board === 'esp32' ? { SDA: 21, SCL: 22 } : { SDA: 18, SCL: 19 };
      device = new DEVICES.oled({ engine, part: { id: 'o', props: { address } }, el: { show: (d) => (dots = d) }, netlist: { arduinoPin: (id, pin) => at[pin] } });
    },
  });
  device?.frame();
  const rows = dots ? Array.from({ length: 64 }, (_, y) => Array.from(dots.subarray(y * 128, y * 128 + 128), (d) => ' #'[d]).join('').trimEnd()) : [];
  return { out, rows, lit: rows.join('').replaceAll(' ', '').length, silent: [...(bus?.silent ?? [])] };
}
const HI = ['#   #   #', '#   #', '#   #  ##', '#####   #', '#   #   #', '#   #   #', '#   #  ###'];
for (const board of ['uno', 'esp32']) {
  const r = oled(board, 'display.print("Hi"); display.display();');
  check(`${board}: text on an OLED`, r.rows.slice(0, 7).join('|') === HI.join('|') && !r.rows.slice(7).join(''), `${r.out}\n${r.rows.slice(0, 9).join('\n')}`);
}
const turned = oled('uno', 'display.setRotation(2); display.fillRect(0, 0, 4, 2, WHITE); display.display();');
check('an OLED turned round', turned.lit === 8 && turned.rows[63] === `${' '.repeat(124)}####`, `${turned.lit} dots`);
check('an OLED without display()', oled('uno', 'display.print("Hi");').lit === 0);
check('an OLED with a wrong address', oled('uno', 'display.print("Hi"); display.display();', { address: 0x3d }).silent.join() === '60');
check('an OLED needs 1 KB', oled('uno', 'big[1] = 1;', { top: 'byte big[900];' }).out === 'no memory\n');
check('settings for 128 × 32 on an OLED with 64 rows', oled('uno', 'display.fillRect(0, 0, 8, 4, WHITE); display.display();', { size: '128, 32' }).rows.slice(0, 9).join('|') === '|########||########||########||########|');
check('fonts in a tab', play('uno', '#include <Adafruit_GFX.h>\n#include <Fonts/Mini.h>\nvoid setup() { Serial.begin(9600); GFXcanvas1 c(16, 16); c.setFont(&Mini); c.setCursor(0, 8); c.print("A"); Serial.print(c.getCursorX()); Serial.print(c.getPixel(0, 7)); Serial.print(c.getPixel(1, 7)); }\nvoid loop() {}',
  { tabs: { 'Mini.h': 'const uint8_t MiniBits[] PROGMEM = {0xA0};\nconst GFXglyph MiniGlyphs[] PROGMEM = {{0, 3, 1, 4, 0, -1}};\nconst GFXfont Mini PROGMEM = {(uint8_t *)MiniBits, (GFXglyph *)MiniGlyphs, 65, 65, 9};' } }) === '410');
check('Keypad', play('uno', '#include <Keypad.h>\nchar keys[2][2] = {{\'1\', \'2\'}, {\'3\', \'4\'}}; byte rows[] = {4, 5}, cols[] = {6, 7};\nKeypad pad(makeKeymap(keys), rows, cols, 2, 2);\nvoid setup() { Serial.begin(9600); }\nvoid loop() { char k = pad.getKey(); if (k) Serial.println(k); }', {
  ms: 400,
  act(mcu, t) {
    const press = () => mcu.setInput(5, !(t >= 100 && t < 200 && mcu.pinState(6) === 0));
    mcu.setInput(4, true);
    mcu.onPinsChanged = press;
    press();
  },
}) === '3\n');
const shine = watch('#include <SevSeg.h>\nSevSeg s;\nvoid setup() { byte d[] = {10}; byte p[] = {2, 3, 4, 5, 6, 7, 8, 9}; s.begin(COMMON_CATHODE, 1, d, p, true); s.setNumber(1); }\nvoid loop() { s.refreshDisplay(); }', 3);
const dark = watch('#include <SevSeg.h>\nSevSeg s;\nvoid setup() { byte d[] = {10}; byte p[] = {2, 3, 4, 5, 6, 7, 8, 9}; s.begin(COMMON_CATHODE, 1, d, p, true); s.setNumber(1); }\nvoid loop() { s.refreshDisplay(); }', 2);
check('SevSeg', shine.duty > 0.8 && dark.duty === 0, `segment B ${shine.duty}, segment A ${dark.duty}`);

/** Colours that a sketch sends to 3 NeoPixels, as text, one for each show(). */
function shows(board, setup) {
  const sent = [];
  const out = play(board, `#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel strip(3, 4, NEO_GRB + NEO_KHZ800);\nvoid setup() { strip.begin(); ${setup} }\nvoid loop() {}\n`, {
    start: (mcu) => (mcu.env.pixels = { send: (pin, bytes) => sent.push(`${pin}: ${bytes ? Buffer.from(bytes).toString('hex') : 'no output'}`) }),
  });
  return out || sent.join(' | ');
}
for (const board of ['uno', 'esp32']) {
  for (const [name, setup, want] of [
    ['colours of NeoPixels', 'strip.setPixelColor(0, 255, 16, 1); strip.setPixelColor(2, strip.Color(2, 3, 4)); strip.setPixelColor(3, 255, 255, 255); strip.show();', '4: 10ff01000000030204'],
    ['brightness of NeoPixels', 'strip.setBrightness(127); strip.fill(0xFF8000, 1); strip.show();', '4: 000000407f00407f00'],
    ['a rainbow colour', 'strip.setPixelColor(0, strip.ColorHSV(21845)); strip.setPixelColor(1, strip.gamma32(0x808080)); strip.show();', '4: ff00002a2a2a000000'],
    ['NeoPixels, twice', 'strip.fill(1); strip.show(); strip.clear(); strip.show();', '4: 000001000001000001 | 4: 000000000000000000'],
  ]) {
    const got = shows(board, setup);
    check(`${board}: ${name}`, got === want, `sent ${got}\n    instead of ${want}`);
  }
}

/** Somebody uses the IR remote: keys = [[ms, code, or null to let go]…]. Gives back what the sketch prints. */
function remote(board, code, keys, { ms = 1000, trouble } = {}) {
  let engine, used;
  const out = play(board, code, {
    ms,
    start(mcu) {
      mcu.setInput(2, true);
      engine = {
        mcu, board: BOARDS[board], pinNets: { 2: 7 }, get cycles() { return mcu.time; }, isPowered: () => true,
        schedule: (cycles, fn) => mcu.schedule(cycles, fn), setInput: (pin, on) => mcu.setInput(pin, on), claimPin() {}, freePin() {},
      };
      engine.infrared = new InfraredBus(engine);
      new DEVICES.irReceiver({ engine, part: { id: 'v' }, netlist: { reach: () => new Set([7]) } });
      used = new DEVICES.irRemote({ engine, part: { id: 'r' } });
    },
    act(mcu, t) {
      for (const [at, key] of keys) if (at === t) used.interact('key', key);
    },
  });
  return trouble ? out + Object.entries(engine.mcu.irInput.trouble).filter(([, v]) => v).map(([k]) => k) : out;
}
const IR = (more = '', setup = '') => `#include <IRremote.hpp>\nvoid setup() { Serial.begin(115200); IrReceiver.begin(2, ENABLE_LED_FEEDBACK); ${setup} }\nvoid loop() { ${more} if (IrReceiver.decode()) { Serial.print(IrReceiver.decodedIRData.command, HEX); if (IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT) Serial.print('r'); Serial.print(' '); IrReceiver.resume(); } }\n`;
const OLD_IR = '#include <IRremote.h>\nIRrecv irrecv(2);\ndecode_results results;\nvoid setup() { Serial.begin(9600); irrecv.enableIRIn(); }\nvoid loop() { if (irrecv.decode(&results)) { Serial.print(results.value, HEX); Serial.print(\' \'); irrecv.resume(); } }\n';
for (const board of ['uno', 'esp32']) {
  for (const [name, code, keys, want, how] of [
    ['a key of the IR remote', IR(), [[150, 0x45], [180, null], [400, 0x16], [430, null]], '45 16 '],
    ['a key that is held', IR(), [[150, 0x1c], [550, null]], '1C 1Cr 1Cr 1Cr '],
    ['three quick keys', IR(), [[150, 0x0c], [155, null], [200, 0x18], [205, null], [250, 0x5e], [255, null]], 'C 18 5E '],
    ['an IR sketch for version 2', OLD_IR, [[150, 0x45], [350, null]], 'FFA25D FFFFFFFF '],
    ['IR without resume()', IR().replace('IrReceiver.resume();', ''), [[150, 0x45], [180, null], [800, 0x16], [830, null]], /^(45 )+resume$/, { trouble: true }],
  ]) {
    const got = remote(board, code, keys, how);
    check(`${board}: ${name}`, want.test?.(got) ?? got === want, `printed ${show(got)}\n    instead of ${want}`);
  }
}
check('tone() takes the timer of the IR library', remote('uno', IR('', 'tone(8, 440, 20);'), [[150, 0x45], [180, null]], { trouble: true }) === 'timer');

// ---------------------------------------------------------------- mistakes

refuses('a missing semicolon', 'void setup() {\n  int a = 5\n  a++;\n}\nvoid loop() {}\n', 2, /expected ';'/);
refuses('an unknown name', 'void setup() {\n  digitalWrit(13, HIGH);\n}\nvoid loop() {}\n', 2, /digitalWrit/);
refuses('a missing loop()', 'void setup() {}\nvoid Loop() {}\n', 2, /'loop'.*'Loop'/);
refuses('a missing library', 'Servo s;\nvoid setup() {}\nvoid loop() {}\n', 1, /#include <Servo.h>/);
refuses('a mistake in a tab', '#include "a.h"\nvoid setup() {}\nvoid loop() {}\n', 2, /expected/, { tabs: { 'a.h': 'int a;\nint b\n;int c c;\n' }, file: 'a.h', ...{ tabs: { 'a.h': 'int a;\nint b c;\n' } } });
refuses('too many variables for an Uno', 'int a[1000];\nint b[100];\nvoid setup() { a[1] = b[1]; }\nvoid loop() {}\n', 1, /Not enough memory/);
check('stops at a place outside an array', /stopped: \d+: /.test(play('uno', 'int f(int a) { return f(a + 1) + 1; }\nvoid setup() { f(1); }\nvoid loop() {}\n')));

// ---------------------------------------------------------------- memory, in bytes, measured with avr-g++

for (const [name, code, real] of [
  ['an empty sketch', 'void setup() {}\nvoid loop() {}\n', 9],
  ['Serial', 'void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(millis()); }\n', 188],
  ['a String', 'String s; void setup() { Serial.begin(9600); s = "a"; s += millis(); Serial.println(s); } void loop() {}', 206],
  ['virtual functions', 'class A { public: virtual void go() { Serial.println(1); } int x; }; class B : public A { public: void go() { Serial.println(2); } }; A a; B b; A *p[2] = {&a, &b}; void setup() { Serial.begin(9600); p[millis() & 1]->go(); } void loop() {}', 212],
  ['two OLED displays', '#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(128, 64, &Wire, -1);\nAdafruit_SSD1306 other(128, 32);\nint numbers[20];\nvoid setup() { display.begin(SSD1306_SWITCHCAPVCC, 0x3C); other.begin(SSD1306_SWITCHCAPVCC, 0x3D); display.println(numbers[3]); other.println("two"); display.display(); other.display(); }\nvoid loop() { numbers[2]++; }', 456],
]) {
  setBoard('uno');
  const { memory } = compile(code);
  check(`memory of ${name}`, Math.abs(memory.used - real) <= 12, `${memory.used} bytes, really ${real}`);
}

// ---------------------------------------------------------------- sketches that could hang the page

const twice = Array.from({ length: 40 }, (_, i) => `#define A${i} A${i + 1} A${i + 1}`).join('\n');
const nested = Object.fromEntries(Array.from({ length: 19 }, (_, i) => [`t${i}.h`, `#include "t${i + 1}.h"\n#include "t${i + 1}.h"\n`]));
for (const [name, says, code, tabs, board = 'uno'] of [
  ['macros that double', /refused: .*too long/, `${twice}\n#define A40 x++;\nint x;\nvoid setup() { A0 }\nvoid loop() {}`],
  ['files that double', /refused: .*too long/, 'int x;\nvoid setup() {\n#include "t0.h"\n}\nvoid loop() {}', { ...nested, 't19.h': 'x++;\n' }],
  ['a file that includes itself', /refused: .*circles/, '#include "a.h"\nvoid setup() {}\nvoid loop() {}', { 'a.h': '#include "a.h"\n' }],
  ['a template without end', /refused: .*too many versions/, 'template <int N> int f() { return f<N + 1>(); }\nvoid setup() { f<0>(); }\nvoid loop() {}'],
  ['20,000 brackets', /refused: .*nested too deeply/, `void setup() { int a = ${'('.repeat(20000)}1${')'.repeat(20000)}; }\nvoid loop() {}`],
  ['a function that calls itself', /stopped: 1: too much recursion/, 'int f(int a) { return f(a + 1) + 1; }\nvoid setup() { f(1); }\nvoid loop() {}'],
  ['a loop without end', /^$/, 'void setup() { while (true) {} }\nvoid loop() {}'],
  ['a String that grows', /^full\n$/, 'String s;\nvoid setup() { Serial.begin(9600); unsigned n; do { n = s.length(); s += "0123456789"; } while (s.length() > n); Serial.println(n > 1000 && n < 2048 ? "full" : "?"); }\nvoid loop() {}'],
  ['restarts without end', /^$/, 'void setup() { ESP.restart(); }\nvoid loop() {}', {}, 'esp32'],
]) {
  const t = performance.now();
  const out = play(board, code, { tabs });
  const took = performance.now() - t;
  check(name, says.test(out) && took < 3000, `${show(out)} in ${Math.round(took)} ms`);
}

// ---------------------------------------------------------------- safety

// A shared link brings somebody else's sketch, and Start runs what the translator made of it. So a
// program may only use names that we wrote, whatever the sketch calls its things or puts in a text.
const OURS = new Set(['$', '$lib', 'Math', 'undefined', 'NaN', 'Infinity', 'Number', 'Array', 'String', 'Object', 'Set', 'Map', 'BigInt']);
for (const k of ['Int8', 'Uint8', 'Int16', 'Uint16', 'Int32', 'Uint32', 'Float32', 'Float64']) OURS.add(`${k}Array`);
const MADE = /^(v_|f_|C_|s\d+_|\$)[\w$]*$|^\w{1,3}\d*$/;
const NEVER = new Set(['constructor', 'prototype', '__proto__', 'arguments', 'caller', 'callee', 'apply', 'bind']);

/** Names in a program that are not ours. */
function strangers(code) {
  const declared = new Set();
  const used = new Set();
  const odd = new Set();
  const pattern = (n) => {
    if (!n) return;
    if (n.type === 'Identifier') declared.add(n.name);
    else if (n.type === 'ArrayPattern') n.elements.forEach(pattern);
    else if (n.type === 'ObjectPattern') n.properties.forEach((p) => pattern(p.value ?? p.argument));
    else if (n.type === 'RestElement') pattern(n.argument);
    else if (n.type === 'AssignmentPattern') {
      pattern(n.left);
      visit(n.right);
    }
  };
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return void n.forEach(visit);
    switch (n.type) {
      case 'Identifier':
        used.add(n.name);
        return;
      case 'MemberExpression':
        visit(n.object);
        if (n.computed) visit(n.property);
        else if (NEVER.has(n.property.name)) odd.add(`.${n.property.name}`);
        if (n.computed && typeof n.property.value === 'string') odd.add(`["${n.property.value}"]`);
        return;
      case 'Property':
      case 'MethodDefinition':
      case 'PropertyDefinition':
        if (n.computed) odd.add('a computed name');
        visit(n.value);
        return;
      case 'AssignmentExpression': {
        // C_Shape.prototype.$draw=…: how the translator gives a class its virtual functions
        const { object: of, property, computed } = n.left;
        const virtual = of?.type === 'MemberExpression' && !of.computed && of.property.name === 'prototype' && /^C_/.test(of.object.name) && !computed && MADE.test(property.name);
        visit(virtual ? of.object : n.left);
        visit(n.right);
        return;
      }
      case 'VariableDeclarator':
        pattern(n.id);
        visit(n.init);
        return;
      case 'CatchClause':
        pattern(n.param);
        visit(n.body);
        return;
      case 'LabeledStatement':
        visit(n.body);
        return;
      case 'BreakStatement':
      case 'ContinueStatement':
        return;
      case 'ImportExpression':
      case 'MetaProperty':
      case 'TaggedTemplateExpression':
        odd.add(n.type);
        return;
      case 'ClassDeclaration':
      case 'ClassExpression':
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        if (n.id) declared.add(n.id.name);
        n.params?.forEach(pattern);
        visit(n.superClass);
        visit(n.body);
        return;
      default:
        for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') visit(n[k]);
    }
  };
  visit(parseAst(`(function* ($, $lib) {${code}\n})`));
  for (const d of declared) if (!MADE.test(d)) odd.add(`declares ${d}`);
  for (const u of used) if (!declared.has(u) && !OURS.has(u)) odd.add(`uses ${u}`);
  return [...odd];
}

const WORDS = ['constructor', '__proto__', 'prototype', 'toString', 'valueOf', 'hasOwnProperty', 'eval', 'Function', 'window', 'globalThis', 'document', 'self', 'arguments', 'require', 'process', 'then', 'apply', 'call', 'fetch', 'localStorage', 'alert', '$', '$lib'];
const TEXTS = ['`', '${alert(1)}', '");alert(1);//', "');alert(1);//", '*/alert(1);/*', '\\");alert(1);//', '\u2028alert(1)//', '</script><script>alert(1)</script>', '\\u0022);alert(1)//', '\\x22);alert(1)//', '\\\n");alert(1);//'];
const hostile = [
  ...WORDS.flatMap((w) => [
    sketch('', `${w}(1);`), sketch('', `${w}("alert(1)");`), sketch('', `Serial.${w}("alert(1)");`), sketch('', `int x = ${w};`), sketch('', `std::${w}(1);`), sketch('', `${w}::${w}(1);`),
    sketch(`int ${w} = 5;`, `${w}++; Serial.println(${w});`), sketch(`void ${w}() {}`, `${w}();`), sketch(`struct ${w} { int x; }; ${w} q;`, 'q.x = 1;'), sketch(`struct S { int ${w}; }; S q;`, `q.${w} = 1;`),
    sketch(`struct S { int ${w}(int a) { return a; } }; S q;`, `q.${w}(1);`), sketch('struct S { int a; }; S q;', `q.${w};`), sketch(`enum E { ${w}, B }; E e = ${w};`, ''), sketch(`#define ${w} 5\nint a = ${w};`, ''),
    sketch(`int ${w} = 5;`, `int a = ${w}; int ${w} = 2; ::${w} += ${w}; { char ${w} = ${w}; }`), sketch('', `::${w}(1); int x = ::${w};`),
    sketch(`template <typename ${w}> ${w} big(${w} a) { return a; }`, 'big(1);'), sketch(`#include <Servo.h>\nServo ${w};`, `${w}.attach(3); ${w}.${w}(1);`), sketch('', `auto ${w} = [](int a) { return a; }; ${w}(1);`),
  ]),
  ...TEXTS.flatMap((t) => [
    sketch('', `Serial.println("${t}");`), sketch('', `Serial.println(F("${t}"));`), sketch(`// ${t}\nint a;`, ''), sketch(`/* ${t} */ int a;`, ''), sketch(`#define X "${t}"`, 'Serial.println(X);'),
    sketch('#define X(a) #a', `Serial.println(X(${t}));`), sketch('', `char c = '${t}';`), sketch(`int a${t} = 1;`, ''), sketch('', `int a = 1${t};`), sketch('', `Serial.println(R"(${t})");`),
  ]),
];
hostile.push(sketch('', 'int a = ::5;'), sketch('', 'int a; while (a = std::5) ;'), sketch('namespace n { int q; }', 'n::"x";'));
/** Sketches with the libraries that are C++ text: their programs hold the libraries too. */
const withLibraries = [
  IR(), OLD_IR, '#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel s(8, 6);\nvoid setup() { s.begin(); s.rainbow(); s.show(); }\nvoid loop() {}\n',
  '#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 d(128, 64, &Wire, -1);\nvoid setup() { d.begin(SSD1306_SWITCHCAPVCC, 0x3C); d.drawBitmap(0, 0, d.getBuffer(), 8, 8, WHITE); d.println(1.5); d.display(); }\nvoid loop() {}\n',
  '#include <Keypad.h>\nchar k[1][1] = {{\'1\'}}; byte p[] = {2}, q[] = {3};\nKeypad pad(makeKeymap(k), p, q, 1, 1);\nvoid setup() { pad.getKeys(); pad.waitForKey(); }\nvoid loop() {}\n',
  '#include <SevSeg.h>\nSevSeg s;\nvoid setup() { byte d[] = {10}, p[] = {2, 3, 4, 5, 6, 7, 8, 9}; s.begin(COMMON_ANODE, 1, d, p); s.setChars("a"); s.setNumberF(1.5, 1); s.refreshDisplay(); }\nvoid loop() {}\n',
];
let accepted = 0;
for (const board of ['uno', 'esp32']) {
  setBoard(board);
  for (const code of [...hostile, ...withLibraries, ...lessons.map((l) => l[1])]) {
    if (typeof code !== 'string') continue;
    const p = compile(code);
    check('the translator never breaks', p.ok || !/internal translator error/.test(p.errors[0].message), `${show(code)}: ${p.ok || p.errors[0].message}`);
    if (!p.ok) continue;
    accepted++;
    const odd = strangers(p.code);
    check('only our own names in the program', !odd.length, `${odd.join(', ')} from ${show(code)}`);
  }
}
check('some of the hostile sketches are good C++', accepted > 200, `${accepted}`);

console.log(wrong.length ? `${wrong.length} of ${checks} checks went wrong:\n  ${wrong.slice(0, 25).join('\n  ')}` : `All ${checks} checks of the simulator's engine are right.`);
process.exitCode = wrong.length ? 1 : 0;
