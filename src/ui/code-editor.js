// The sketch editor: CodeMirror 6 with C++ highlighting, Arduino-aware autocomplete and
// live error checking (the same translator that runs the sketch reports the problems).
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection,
  dropCursor, highlightSpecialChars, rectangularSelection, Decoration,
} from '@codemirror/view';
import { EditorState, Annotation, StateEffect, StateField } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { syntaxHighlighting, HighlightStyle, indentOnInput, bracketMatching, foldGutter, foldKeymap, indentUnit } from '@codemirror/language';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap, snippetCompletion } from '@codemirror/autocomplete';
import { linter, lintGutter, forceLinting } from '@codemirror/lint';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { compile, LIB_META, KNOWN_NAMES } from '../arduino/compiler.js';

const External = Annotation.define();

// Highlighted ranges ("look here" marks, e.g. the numbers a lesson changes). Cleared on any edit.
const setMarks = StateEffect.define();
const markDeco = Decoration.mark({ class: 'cm-flash' });
const marksField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) if (e.is(setMarks)) return Decoration.set(e.value.map(([a, b]) => markDeco.range(a, b)), true);
    return tr.docChanged ? Decoration.none : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// Spotlight: some lines lit, the rest dimmed (lessons). Cleared on any edit.
const setSpot = StateEffect.define();
const spotField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (!e.is(setSpot)) continue;
      const lit = new Set(e.value);
      if (!lit.size) return Decoration.none;
      const all = [];
      for (let n = 1; n <= tr.state.doc.lines; n++) {
        all.push(Decoration.line({ class: lit.has(n) ? 'cm-lit' : 'cm-dim' }).range(tr.state.doc.line(n).from));
      }
      return Decoration.set(all);
    }
    return tr.docChanged ? Decoration.none : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ---------------------------------------------------------------- theme

const theme = EditorView.theme(
  {
    '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--code-bg)', color: '#d6dde5' },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
    '.cm-content': { caretColor: '#5ce1e6', padding: '8px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#5ce1e6', borderLeftWidth: '2px' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#1f4a5c !important' },
    '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: '#4a5866', border: 'none', paddingLeft: '4px' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#9fb0bf' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.035)' },
    '.cm-foldPlaceholder': { backgroundColor: '#24303b', border: 'none', color: '#9fb0bf' },
    '.cm-matchingBracket': { backgroundColor: 'rgba(92,225,230,0.18)', outline: '1px solid rgba(92,225,230,0.45)' },
    '.cm-selectionMatch': { backgroundColor: 'rgba(92,225,230,0.12)' },
    '.cm-tooltip': { backgroundColor: '#1b232c', border: '1px solid #2e3a46', borderRadius: '8px', boxShadow: '0 10px 30px rgba(0,0,0,.45)' },
    '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--mono)', fontSize: '12.5px', maxHeight: '16em' },
    '.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px 3px 6px !important' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: '#0e5b63', color: '#fff' },
    '.cm-completionDetail': { color: '#8a99a8', fontStyle: 'normal', marginLeft: '10px' },
    '.cm-completionInfo': { padding: '8px 10px', fontFamily: 'var(--sans)', fontSize: '12.5px', lineHeight: '1.45', maxWidth: '300px' },
    '.cm-diagnostic': { padding: '6px 10px', fontFamily: 'var(--sans)', fontSize: '12.5px' },
    '.cm-flash': { backgroundColor: 'rgba(45, 212, 191, 0.28)', outline: '1.5px solid #2dd4bf', borderRadius: '3px' },
    '.cm-line.cm-lit': { backgroundColor: 'rgba(45, 212, 191, 0.17)', boxShadow: 'inset 3px 0 0 #2dd4bf' },
    '.cm-line.cm-dim': { opacity: '0.35' },
    '.cm-diagnostic-error': { borderLeft: '3px solid var(--err)' },
    '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--err)', textUnderlineOffset: '3px' },
    '.cm-lint-marker-error': { content: 'none' },
    '.cm-panels': { backgroundColor: '#161d24', color: '#d6dde5' },
    '.cm-searchMatch': { backgroundColor: 'rgba(255, 200, 0, 0.25)' },
    '.cm-line.cm-runtime-error': { backgroundColor: 'rgba(248, 81, 73, 0.12)' },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.modifier], color: '#c792ea' },
  { tag: [t.typeName, t.standard(t.typeName)], color: '#5ce1e6' },
  { tag: t.processingInstruction, color: '#f78c6c' },
  { tag: [t.string, t.special(t.string)], color: '#c3e88d' },
  { tag: [t.number, t.bool, t.null, t.atom], color: '#f78c6c' },
  { tag: t.character, color: '#c3e88d' },
  { tag: [t.lineComment, t.blockComment], color: '#617587', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#82aaff' },
  { tag: t.macroName, color: '#ffcb6b' },
  { tag: [t.operator, t.punctuation, t.bracket], color: '#a6b5c4' },
  { tag: t.propertyName, color: '#d6dde5' },
  { tag: t.definition(t.variableName), color: '#eeffff' },
]);

// ---------------------------------------------------------------- completions

const FUNCS = [
  ['pinMode', 'pinMode(${pin}, ${OUTPUT})', 'Set a pin as INPUT, OUTPUT or INPUT_PULLUP'],
  ['digitalWrite', 'digitalWrite(${pin}, ${HIGH})', 'Set an output pin HIGH (5V) or LOW (0V)'],
  ['digitalRead', 'digitalRead(${pin})', 'Read HIGH or LOW from a pin'],
  ['analogRead', 'analogRead(${A0})', 'Read a voltage on A0–A5 as 0…1023'],
  ['analogWrite', 'analogWrite(${pin}, ${value})', 'PWM output 0…255 on pins 3, 5, 6, 9, 10, 11'],
  ['delay', 'delay(${ms})', 'Pause for a number of milliseconds'],
  ['delayMicroseconds', 'delayMicroseconds(${us})', 'Pause for microseconds'],
  ['millis', 'millis()', 'Milliseconds since the sketch started (unsigned long)'],
  ['micros', 'micros()', 'Microseconds since the sketch started'],
  ['tone', 'tone(${pin}, ${frequency})', 'Play a square wave (buzzer). Optional 3rd argument: duration in ms'],
  ['noTone', 'noTone(${pin})', 'Stop tone()'],
  ['pulseIn', 'pulseIn(${pin}, ${HIGH})', 'Length of a pulse in µs (e.g. ultrasonic echo)'],
  ['map', 'map(${value}, ${fromLow}, ${fromHigh}, ${toLow}, ${toHigh})', 'Re-scale a number from one range to another'],
  ['constrain', 'constrain(${x}, ${low}, ${high})', 'Limit a number to a range'],
  ['random', 'random(${max})', 'Random number 0…max-1 (or random(min, max))'],
  ['randomSeed', 'randomSeed(${seed})', 'Seed the random generator'],
  ['abs', 'abs(${x})', 'Absolute value'],
  ['min', 'min(${a}, ${b})', 'Smaller of two numbers'],
  ['max', 'max(${a}, ${b})', 'Larger of two numbers'],
  ['sq', 'sq(${x})', 'x squared'],
  ['sqrt', 'sqrt(${x})', 'Square root'],
  ['pow', 'pow(${base}, ${exponent})', 'Power'],
  ['sin', 'sin(${radians})', 'Sine'],
  ['cos', 'cos(${radians})', 'Cosine'],
  ['round', 'round(${x})', 'Round to the nearest whole number'],
  ['floor', 'floor(${x})', 'Round down'],
  ['ceil', 'ceil(${x})', 'Round up'],
  ['isnan', 'isnan(${x})', 'True if the value is "not a number" (failed sensor read)'],
  ['bitRead', 'bitRead(${x}, ${bit})', 'Read one bit of a number'],
  ['bitWrite', 'bitWrite(${x}, ${bit}, ${value})', 'Write one bit of a variable'],
  ['bitSet', 'bitSet(${x}, ${bit})', 'Set one bit of a variable'],
  ['bitClear', 'bitClear(${x}, ${bit})', 'Clear one bit of a variable'],
  ['highByte', 'highByte(${x})', 'High byte of a 16-bit value'],
  ['lowByte', 'lowByte(${x})', 'Low byte of a 16-bit value'],
  ['attachInterrupt', 'attachInterrupt(digitalPinToInterrupt(${2}), ${function}, ${RISING})', 'Run a function when pin 2 or 3 changes'],
  ['detachInterrupt', 'detachInterrupt(digitalPinToInterrupt(${2}))', 'Stop an interrupt'],
  ['digitalPinToInterrupt', 'digitalPinToInterrupt(${pin})', 'Interrupt number for pin 2 or 3'],
  ['sprintf', 'sprintf(${buffer}, "${format}", ${value})', 'Format text into a char array (no %f on the Uno — use dtostrf)'],
  ['dtostrf', 'dtostrf(${value}, ${width}, ${decimals}, ${buffer})', 'Float to text in a char array'],
  ['strlen', 'strlen(${text})', 'Length of a C string'],
  ['strcmp', 'strcmp(${a}, ${b})', 'Compare two C strings (0 = equal)'],
  ['strcpy', 'strcpy(${dest}, ${src})', 'Copy a C string'],
  ['atoi', 'atoi(${text})', 'Text to int'],
  ['String', 'String(${value})', 'Make a String from a number or text'],
  ['F', 'F("${text}")', 'Keep text in flash memory (saves RAM)'],
];

const SERIAL_DOC = {
  begin: ['begin(${9600})', 'Start serial communication (the monitor runs at 9600 baud)'],
  print: ['print(${value})', 'Send text or a number'],
  println: ['println(${value})', 'Send text or a number and start a new line'],
  write: ['write(${byte})', 'Send one raw byte'],
  available: ['available()', 'Number of bytes waiting to be read'],
  read: ['read()', 'Read one byte (-1 if none)'],
  peek: ['peek()', 'Look at the next byte without removing it'],
  readString: ['readString()', 'Read all text (waits for the timeout)'],
  readStringUntil: ["readStringUntil('${\\n}')", 'Read text up to a character'],
  parseInt: ['parseInt()', 'Read a whole number from the input'],
  parseFloat: ['parseFloat()', 'Read a decimal number from the input'],
  setTimeout: ['setTimeout(${ms})', 'How long read functions wait (default 1000 ms)'],
  flush: ['flush()', 'Wait until all output is sent'],
  end: ['end()', 'Stop serial'],
  availableForWrite: ['availableForWrite()', 'Free space in the send buffer'],
  find: ['find("${text}")', 'Wait until some text arrives'],
};

const LIB_DOC = {
  Servo: { attach: 'attach(${pin})', write: 'write(${angle})', writeMicroseconds: 'writeMicroseconds(${us})', read: 'read()', attached: 'attached()', detach: 'detach()', readMicroseconds: 'readMicroseconds()' },
  LiquidCrystal_I2C: { init: 'init()', begin: 'begin()', backlight: 'backlight()', noBacklight: 'noBacklight()', clear: 'clear()', home: 'home()', setCursor: 'setCursor(${col}, ${row})', print: 'print(${text})', write: 'write(${byte})', createChar: 'createChar(${0}, ${bitmap})', cursor: 'cursor()', noCursor: 'noCursor()', blink: 'blink()', noBlink: 'noBlink()', display: 'display()', noDisplay: 'noDisplay()', scrollDisplayLeft: 'scrollDisplayLeft()', scrollDisplayRight: 'scrollDisplayRight()' },
  DHT: { begin: 'begin()', readTemperature: 'readTemperature()', readHumidity: 'readHumidity()', computeHeatIndex: 'computeHeatIndex(${t}, ${h}, false)', read: 'read()' },
  Stepper: { setSpeed: 'setSpeed(${rpm})', step: 'step(${steps})' },
  NewPing: { ping_cm: 'ping_cm()', ping_in: 'ping_in()', ping: 'ping()', ping_median: 'ping_median(${5})', convert_cm: 'convert_cm(${us})' },
};

const STRING_DOC = {
  length: 'length()', charAt: 'charAt(${i})', indexOf: 'indexOf(${text})', lastIndexOf: 'lastIndexOf(${text})', substring: 'substring(${from}, ${to})',
  toInt: 'toInt()', toFloat: 'toFloat()', equals: 'equals(${other})', equalsIgnoreCase: 'equalsIgnoreCase(${other})', startsWith: 'startsWith(${text})',
  endsWith: 'endsWith(${text})', compareTo: 'compareTo(${other})', c_str: 'c_str()', toUpperCase: 'toUpperCase()', toLowerCase: 'toLowerCase()',
  trim: 'trim()', concat: 'concat(${value})', replace: 'replace(${find}, ${with})', remove: 'remove(${index})', setCharAt: 'setCharAt(${i}, ${c})',
};

const TYPES = ['void', 'int', 'long', 'unsigned', 'float', 'double', 'bool', 'boolean', 'byte', 'char', 'word', 'String', 'const', 'static', 'volatile', 'uint8_t', 'uint16_t', 'uint32_t', 'int16_t', 'int32_t'];
const KEYWORDS = ['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'true', 'false', 'sizeof', 'enum'];
const CONSTS = ['HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'RISING', 'FALLING', 'CHANGE', 'DEC', 'HEX', 'BIN', 'PI', 'DHT11', 'DHT22'];
const INCLUDES = ['Servo.h', 'LiquidCrystal_I2C.h', 'Wire.h', 'DHT.h', 'Stepper.h', 'NewPing.h'];

const SNIPPETS = [
  snippetCompletion('for (int ${i} = 0; ${i} < ${10}; ${i}++) {\n\t${}\n}', { label: 'for', detail: 'loop', type: 'keyword', boost: 2 }),
  snippetCompletion('if (${condition}) {\n\t${}\n}', { label: 'if', detail: 'block', type: 'keyword', boost: 2 }),
  snippetCompletion('while (${condition}) {\n\t${}\n}', { label: 'while', detail: 'loop', type: 'keyword', boost: 1 }),
  snippetCompletion('void setup() {\n\t${}\n}\n\nvoid loop() {\n\t\n}', { label: 'setup/loop', detail: 'sketch skeleton', type: 'keyword' }),
];

function objectsIn(text) {
  const map = new Map();
  for (const m of text.matchAll(/\b(Servo|LiquidCrystal_I2C|DHT|Stepper|NewPing)\s+(\w+)/g)) map.set(m[2], m[1]);
  for (const m of text.matchAll(/\bString\s+(\w+)/g)) map.set(m[1], 'String');
  return map;
}

function identifiersIn(text) {
  const out = new Set();
  for (const m of text.matchAll(/\b(?:int|long|float|double|bool|boolean|byte|char|word|String|unsigned\s+(?:int|long|char)|uint8_t|uint16_t|uint32_t|void)\s+(\w+)/g)) out.add(m[1]);
  for (const m of text.matchAll(/#define\s+(\w+)/g)) out.add(m[1]);
  return [...out];
}

function arduinoCompletions(ctx) {
  const text = ctx.state.doc.toString();
  const line = ctx.state.doc.lineAt(ctx.pos);
  const before = line.text.slice(0, ctx.pos - line.from);

  const inc = /#include\s*[<"]([\w.]*)$/.exec(before);
  if (inc) {
    return { from: ctx.pos - inc[1].length, options: INCLUDES.map((l) => ({ label: l, type: 'namespace', apply: l + '>' })) };
  }

  const member = /(\w+)\.(\w*)$/.exec(before);
  if (member) {
    const [, obj, partial] = member;
    const from = ctx.pos - partial.length;
    let entries = null;
    if (obj === 'Serial') entries = Object.entries(SERIAL_DOC).map(([k, [snip, info]]) => snippetCompletion(snip, { label: k, type: 'method', info }));
    else if (obj === 'Wire') entries = KNOWN_NAMES.wire.map((k) => ({ label: k, type: 'method', apply: k + '()' }));
    else {
      const cls = objectsIn(text).get(obj);
      if (cls === 'String') entries = Object.entries(STRING_DOC).map(([k, snip]) => snippetCompletion(snip, { label: k, type: 'method' }));
      else if (cls) {
        entries = Object.keys(LIB_META[cls].methods).map((k) => snippetCompletion(LIB_DOC[cls]?.[k] ?? `${k}()`, { label: k, type: 'method', detail: cls }));
      }
    }
    return entries ? { from, options: entries, validFor: /^\w*$/ } : null;
  }

  const word = ctx.matchBefore(/\w+/);
  if (!word || (word.from === word.to && !ctx.explicit)) return null;
  if (/\/\/.*$/.test(before) && !/".*\/\//.test(before)) return null; // inside a comment
  const options = [
    ...FUNCS.map(([label, snip, info]) => snippetCompletion(snip, { label, type: 'function', info, boost: 1 })),
    ...SNIPPETS,
    ...TYPES.map((label) => ({ label, type: 'type' })),
    ...KEYWORDS.map((label) => ({ label, type: 'keyword' })),
    ...CONSTS.map((label) => ({ label, type: 'constant' })),
    { label: 'Serial', type: 'variable', detail: 'serial monitor' },
    ...['Servo', 'LiquidCrystal_I2C', 'DHT', 'Stepper', 'NewPing'].map((label) => ({ label, type: 'class', detail: 'library' })),
    ...identifiersIn(text).map((label) => ({ label, type: 'variable', boost: -1 })),
  ];
  return { from: word.from, options, validFor: /^\w*$/ };
}

// ---------------------------------------------------------------- editor

/**
 * @param parent  element to mount into
 * @param opts    { doc, onChange(text), onCheck(result), onRun() }
 */
export function createCodeEditor(parent, { doc = '', onChange, onCheck, onRun, onSave } = {}) {
  let lastResult = null;
  let runtimeError = null; // { line, message } shown until the code changes
  let lineClick = null; // called with the line number when a line number is clicked

  const lint = linter(
    (view) => {
      const text = view.state.doc.toString();
      const res = compile(text);
      lastResult = res;
      onCheck?.(res);
      const docLines = view.state.doc.lines;
      const diags = [];
      const add = (e, prefix = '') => {
        const ln = view.state.doc.line(Math.min(Math.max(1, e.line), docLines));
        const col = Math.max(0, Math.min((e.col ?? 1) - 1, ln.length));
        let from = ln.from + col;
        let to = from;
        const rest = ln.text.slice(col);
        const m = /^(\w+|"[^"]*"?|\S)/.exec(rest);
        to = from + (m ? m[0].length : 0);
        if (to === from) {
          from = ln.from;
          to = ln.to;
        }
        diags.push({ from, to, severity: 'error', message: prefix + e.message });
      };
      if (!res.ok) res.errors.forEach((e) => add(e));
      if (runtimeError) add(runtimeError, 'Runtime error: ');
      return diags;
    },
    { delay: 450 },
  );

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers({
          domEventHandlers: {
            mousedown: (v, block) => {
              if (!lineClick) return false;
              v.contentDOM.blur(); // keys keep working as lesson shortcuts
              lineClick(v.state.doc.lineAt(block.from).number);
              return true;
            },
          },
        }),
        highlightActiveLineGutter(),
        foldGutter({ openText: '▾', closedText: '▸' }),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        indentUnit.of('  '),
        EditorState.tabSize.of(2),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion({ override: [arduinoCompletions], icons: true, activateOnTypingDelay: 80 }),
        rectangularSelection(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        cpp(),
        syntaxHighlighting(highlight),
        theme,
        lint,
        lintGutter(),
        marksField,
        spotField,
        keymap.of([
          { key: 'Mod-Enter', run: () => (onRun?.(), true) },
          { key: 'Mod-s', run: () => (onSave?.(), true), preventDefault: true },
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged) return;
          runtimeError = null;
          if (!u.transactions.some((tr) => tr.annotation(External))) onChange?.(u.state.doc.toString());
        }),
      ],
    }),
  });

  return {
    view,
    /** Highlights every occurrence of `text` (or [from, to] ranges); highlight() with nothing clears. */
    highlight(what) {
      let ranges = [];
      if (typeof what === 'string' && what) {
        const doc = view.state.doc.toString();
        for (let i = doc.indexOf(what); i >= 0; i = doc.indexOf(what, i + what.length)) ranges.push([i, i + what.length]);
      } else if (Array.isArray(what)) ranges = what;
      view.dispatch({ effects: setMarks.of(ranges) });
      return ranges.length;
    },
    /** Lights up these line numbers (from 1) and dims the others; an empty list clears. */
    spotlight(lines) {
      const effects = [setSpot.of(lines)];
      if (lines.length) effects.push(EditorView.scrollIntoView(view.state.doc.line(Math.min(lines[0], view.state.doc.lines)).from, { y: 'nearest' }));
      view.dispatch({ effects });
    },
    set onLineClick(fn) {
      lineClick = fn;
    },
    get value() {
      return view.state.doc.toString();
    },
    set value(text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: External.of(true) });
      forceLinting(view);
    },
    /** Latest check result (compiles now if the linter hasn't run yet). */
    check() {
      lastResult = compile(view.state.doc.toString());
      onCheck?.(lastResult);
      return lastResult;
    },
    get result() {
      return lastResult;
    },
    goto(line, col = 1) {
      const ln = view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines));
      const pos = ln.from + Math.min(Math.max(0, col - 1), ln.length);
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
      view.focus();
    },
    showRuntimeError(err) {
      runtimeError = err;
      forceLinting(view);
    },
    clearRuntimeError() {
      if (!runtimeError) return;
      runtimeError = null;
      forceLinting(view);
    },
    focus() {
      view.focus();
    },
  };
}
