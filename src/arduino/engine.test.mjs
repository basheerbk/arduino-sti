// npm test: checks the sketch translator (cpp/) and the virtual board, without a browser.
// What a sketch should print was compared with the real Arduino compiler and a real board's rules.
import { parseAst } from 'vite';
import { setBoard, BOARDS } from '../boards.js';
import { compile } from './cpp/compile.js';
import { VirtualUno } from './runtime.js';
import { LIBS } from './libraries.js';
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
function play(board, code, { tabs, ms = 100, act } = {}) {
  setBoard(board);
  const p = compile(code, tabs);
  if (!p.ok) return `refused: ${failed(p)}`;
  const mcu = new VirtualUno(p, LIBS, BOARDS[board]);
  let out = '';
  mcu.onSerial = (t) => (out += t);
  mcu.onError = (e) => (out += `stopped: ${e.file ? `${e.file}:` : ''}${e.line}: ${e.message}`);
  mcu.env = { sensor: () => null };
  mcu.i2c = { transmit: () => true, read: () => [] };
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

// ---------------------------------------------------------------- the lessons

const lessons = Object.entries(MODULE_1_CODE).concat(...Object.entries(MORE).map(([id, l]) => [[id, l.code], [`${id}, first sketch`, l.first]]));
for (const [id, code] of lessons) {
  if (typeof code !== 'string') continue;
  const out = play('uno', code, { ms: 1500 });
  check(`lesson ${id}`, !/refused:|stopped:/.test(out), out.slice(-200));
}

// ---------------------------------------------------------------- numbers and texts

prints('whole numbers wrap round', { uno: '-32768\n-25536\n255\n', esp32: '32768\n40000\n255\n' }, 'int a = 32767; int b = 200; byte c = 0;', 'a++; c--; Serial.println(a); Serial.println(b * b); Serial.println(c);');
prints('division', '2\n2.50\n-2\n1\n', '', 'Serial.println(5 / 2); Serial.println(5 / 2.0); Serial.println(-5 / 2); Serial.println(5 % 2);');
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
prints('other tabs', '262\n5\n', '#include "pitches.h"\n#include "sum.h"', 'Serial.println(NOTE_C4); Serial.println(sum(2, 3));', { tabs: { 'pitches.h': '#pragma once\n#define NOTE_C4 262\n', 'sum.h': 'int sum(int a, int b);\n', 'sum.cpp': '#include "sum.h"\nint sum(int a, int b) { return a + b; }\n' } });

// ---------------------------------------------------------------- the board

prints('time', '0 5 105\n', '', 'Serial.print(millis()); delay(5); Serial.print(" "); Serial.print(millis()); delay(100); Serial.print(" "); Serial.println(millis());', { ms: 200 });
prints('EEPROM', { uno: '7\n1234\n' }, '#include <EEPROM.h>', 'EEPROM.write(0, 7); EEPROM.put(2, 1234); int v; EEPROM.get(2, v); Serial.println(EEPROM.read(0)); Serial.println(v);');
prints('Preferences', { esp32: '41\n42\n' }, '#include <Preferences.h>\nPreferences p;', 'p.begin("test"); p.clear(); Serial.println(p.getInt("n", 41)); p.putInt("n", 42); Serial.println(p.getInt("n", 0)); p.end();');
prints('printf', { esp32: 'n=5 t=2.50 ok\n' }, '', 'Serial.printf("n=%d t=%.2f %s\\n", 5, 2.5, "ok");');
prints('interrupts', '1\n2\n', 'volatile int n = 0; int last = 0; void hit() { n++; }', 'pinMode(2, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(2), hit, FALLING);', { loop: 'if (n != last) { last = n; Serial.println(n); }', ms: 100, act: (m, t) => m.setInput(2, t % 40 < 20 ? 1 : 0) });
prints('tasks and a queue', { esp32: 'got 1\ngot 2\ngot 3\n' }, 'QueueHandle_t q; void make(void *p) { for (int i = 1; i <= 3; i++) { xQueueSend(q, &i, portMAX_DELAY); vTaskDelay(pdMS_TO_TICKS(10)); } vTaskDelete(NULL); }', 'q = xQueueCreate(2, sizeof(int)); xTaskCreate(make, "make", 2048, NULL, 1, NULL);', { loop: 'int v; if (xQueueReceive(q, &v, portMAX_DELAY)) Serial.printf("got %d\\n", v);' });
prints('deep sleep', { esp32: 'boot 1\nboot 2\nboot 3\n' }, 'RTC_DATA_ATTR int boots = 0;', 'Serial.printf("boot %d\\n", ++boots); esp_sleep_enable_timer_wakeup(200000); esp_deep_sleep_start();', { ms: 1200 });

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
]) {
  setBoard('uno');
  const { memory } = compile(code);
  check(`memory of ${name}`, Math.abs(memory.used - real) <= 32, `${memory.used} bytes, really ${real}`);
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
    sketch(`template <typename ${w}> ${w} big(${w} a) { return a; }`, 'big(1);'), sketch(`#include <Servo.h>\nServo ${w};`, `${w}.attach(3); ${w}.${w}(1);`), sketch('', `auto ${w} = [](int a) { return a; }; ${w}(1);`),
  ]),
  ...TEXTS.flatMap((t) => [
    sketch('', `Serial.println("${t}");`), sketch('', `Serial.println(F("${t}"));`), sketch(`// ${t}\nint a;`, ''), sketch(`/* ${t} */ int a;`, ''), sketch(`#define X "${t}"`, 'Serial.println(X);'),
    sketch('#define X(a) #a', `Serial.println(X(${t}));`), sketch('', `char c = '${t}';`), sketch(`int a${t} = 1;`, ''), sketch('', `int a = 1${t};`), sketch('', `Serial.println(R"(${t})");`),
  ]),
];
hostile.push(sketch('', 'int a = ::5;'), sketch('', 'int a; while (a = std::5) ;'), sketch('namespace n { int q; }', 'n::"x";'));
let accepted = 0;
for (const board of ['uno', 'esp32']) {
  setBoard(board);
  for (const code of [...hostile, ...lessons.map((l) => l[1])]) {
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
