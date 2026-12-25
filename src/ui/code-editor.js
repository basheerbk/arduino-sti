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
import { compile, knownNames } from '../arduino/cpp/compile.js';

const External = Annotation.define();
const recheck = StateEffect.define(); // look for problems again, though the text is the same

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

/**
 * A suggestion with fields to fill in, ${pin} or ${9600}. The editor would take ${9600} for the number of
 * a field, so each field gets a number of its own; the same name twice is one field.
 */
function snippet(template, options) {
  const names = [];
  const numbered = template.replace(/\$\{([^{}]*)\}/g, (_, text) => {
    const again = /^[a-z]/i.test(text) ? names.indexOf(text) : -1;
    return `\${${again < 0 ? names.push(text) : again + 1}:${text}}`;
  });
  return snippetCompletion(numbered, options);
}

/** [name, text to insert, explanation] */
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

/** The same on an ESP32, where these are different or new. */
const ESP32_FUNCS = [
  ['analogRead', 'analogRead(${34})', 'Read a voltage (0 to 3.3V) as 0…4095'],
  ['analogReadMilliVolts', 'analogReadMilliVolts(${34})', 'Read a voltage in millivolts'],
  ['analogWrite', 'analogWrite(${pin}, ${value})', 'PWM output 0…255 on any output pin'],
  ['attachInterrupt', 'attachInterrupt(${pin}, ${function}, ${FALLING})', 'Run a function when a pin changes'],
  ['detachInterrupt', 'detachInterrupt(${pin})', 'Stop an interrupt'],
  ['digitalPinToInterrupt', 'digitalPinToInterrupt(${pin})', 'Interrupt number of a pin'],
  ['sprintf', 'sprintf(${buffer}, "${format}", ${value})', 'Format text into a char array'],
  ['snprintf', 'snprintf(${buffer}, sizeof(${buffer}), "${format}", ${value})', 'Format text into a char array, never past its end'],
  ['ledcAttach', 'ledcAttach(${pin}, ${5000}, ${8})', 'PWM on a pin: frequency in Hz, and bits of resolution'],
  ['ledcWrite', 'ledcWrite(${pin}, ${duty})', 'How long the PWM pin is on (0…255 with 8 bits)'],
  ['ledcWriteTone', 'ledcWriteTone(${pin}, ${frequency})', 'Play a tone on a PWM pin'],
  ['dacWrite', 'dacWrite(${25}, ${value})', 'A real voltage of 0 to 3.3V (0…255) on GPIO25 or 26'],
  ['touchRead', 'touchRead(${T0})', 'Touch pin: the number gets smaller when it is touched'],
  ['xTaskCreate', 'xTaskCreate(${task}, "${name}", ${2048}, NULL, ${1}, NULL)', 'Run a function as a task next to loop()'],
  ['vTaskDelay', 'vTaskDelay(pdMS_TO_TICKS(${ms}))', 'Pause a task'],
  ['esp_sleep_enable_timer_wakeup', 'esp_sleep_enable_timer_wakeup(${10} * 1000000ULL)', 'Wake up from sleep after this many microseconds'],
  ['esp_deep_sleep_start', 'esp_deep_sleep_start()', 'Sleep now; the sketch starts again when it wakes up'],
];

/** Drawing, on a display and in a picture in memory. */
const DRAW_DOC = {
  print: ['print(${value})', 'Write text or a number'], println: ['println(${value})', 'Write text or a number, then go to the next line'], write: 'write(${byte})',
  setCursor: ['setCursor(${x}, ${y})', 'Where the next text starts, in dots from the top left'], setTextSize: ['setTextSize(${1})', '1 is 6 × 8 dots for each letter, 2 is twice as big'],
  setTextColor: ['setTextColor(${WHITE})', 'Colour of the text. A second colour is for its background'], setTextWrap: 'setTextWrap(${false})', setFont: 'setFont(&${font})', cp437: 'cp437(${true})',
  drawPixel: ['drawPixel(${x}, ${y}, ${WHITE})', 'One dot'], drawLine: 'drawLine(${x0}, ${y0}, ${x1}, ${y1}, ${WHITE})', drawFastHLine: 'drawFastHLine(${x}, ${y}, ${width}, ${WHITE})',
  drawFastVLine: 'drawFastVLine(${x}, ${y}, ${height}, ${WHITE})', drawRect: 'drawRect(${x}, ${y}, ${width}, ${height}, ${WHITE})', fillRect: 'fillRect(${x}, ${y}, ${width}, ${height}, ${WHITE})',
  drawRoundRect: 'drawRoundRect(${x}, ${y}, ${width}, ${height}, ${radius}, ${WHITE})', fillRoundRect: 'fillRoundRect(${x}, ${y}, ${width}, ${height}, ${radius}, ${WHITE})',
  drawCircle: ['drawCircle(${x}, ${y}, ${radius}, ${WHITE})', 'x and y are the middle'], fillCircle: 'fillCircle(${x}, ${y}, ${radius}, ${WHITE})',
  drawEllipse: 'drawEllipse(${x}, ${y}, ${rx}, ${ry}, ${WHITE})', fillEllipse: 'fillEllipse(${x}, ${y}, ${rx}, ${ry}, ${WHITE})',
  drawTriangle: 'drawTriangle(${x0}, ${y0}, ${x1}, ${y1}, ${x2}, ${y2}, ${WHITE})', fillTriangle: 'fillTriangle(${x0}, ${y0}, ${x1}, ${y1}, ${x2}, ${y2}, ${WHITE})',
  drawBitmap: ['drawBitmap(${x}, ${y}, ${bitmap}, ${width}, ${height}, ${WHITE})', 'A picture from an array of bytes'], drawXBitmap: 'drawXBitmap(${x}, ${y}, ${bitmap}, ${width}, ${height}, ${WHITE})',
  drawChar: "drawChar(${x}, ${y}, '${A}', ${WHITE}, ${BLACK}, ${2})", fillScreen: 'fillScreen(${BLACK})', setRotation: ['setRotation(${2})', '0 to 3 quarter turns'],
  getTextBounds: ['getTextBounds("${text}", ${0}, ${0}, &${x}, &${y}, &${width}, &${height})', 'How big a text will be'],
  drawRotatedRect: 'drawRotatedRect(${x}, ${y}, ${width}, ${height}, ${angle}, ${WHITE})', fillRotatedRect: 'fillRotatedRect(${x}, ${y}, ${width}, ${height}, ${angle}, ${WHITE})',
  getPixel: 'getPixel(${x}, ${y})',
};

/** How the functions of an object are written: 'text to insert', or [text, explanation]. */
const LIB_DOC = {
  HardwareSerial: {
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
    printf: ['printf("${%d}\\n", ${value})', 'Print text with numbers in it (ESP32)'],
  },
  String: {
    length: 'length()', charAt: 'charAt(${i})', indexOf: 'indexOf(${text})', lastIndexOf: 'lastIndexOf(${text})', substring: 'substring(${from}, ${to})',
    toInt: 'toInt()', toFloat: 'toFloat()', equals: 'equals(${other})', equalsIgnoreCase: 'equalsIgnoreCase(${other})', startsWith: 'startsWith(${text})',
    endsWith: 'endsWith(${text})', compareTo: 'compareTo(${other})', c_str: 'c_str()', toUpperCase: 'toUpperCase()', toLowerCase: 'toLowerCase()',
    trim: 'trim()', concat: 'concat(${value})', replace: 'replace(${find}, ${with})', remove: 'remove(${index})', setCharAt: 'setCharAt(${i}, ${c})',
  },
  Servo: { attach: 'attach(${pin})', write: 'write(${angle})', writeMicroseconds: 'writeMicroseconds(${us})', read: 'read()', attached: 'attached()', detach: 'detach()', readMicroseconds: 'readMicroseconds()' },
  LiquidCrystal_I2C: { init: 'init()', begin: 'begin()', backlight: 'backlight()', noBacklight: 'noBacklight()', clear: 'clear()', home: 'home()', setCursor: 'setCursor(${col}, ${row})', print: 'print(${text})', write: 'write(${byte})', createChar: 'createChar(${0}, ${bitmap})', cursor: 'cursor()', noCursor: 'noCursor()', blink: 'blink()', noBlink: 'noBlink()', display: 'display()', noDisplay: 'noDisplay()', scrollDisplayLeft: 'scrollDisplayLeft()', scrollDisplayRight: 'scrollDisplayRight()' },
  DHT: { begin: 'begin()', readTemperature: 'readTemperature()', readHumidity: 'readHumidity()', computeHeatIndex: 'computeHeatIndex(${t}, ${h}, false)', read: 'read()' },
  Stepper: { setSpeed: 'setSpeed(${rpm})', step: 'step(${steps})' },
  NewPing: { ping_cm: 'ping_cm()', ping_in: 'ping_in()', ping: 'ping()', ping_median: 'ping_median(${5})', convert_cm: 'convert_cm(${us})' },
  Keypad: {
    getKey: ['getKey()', 'The key that was just pressed, or NO_KEY'], waitForKey: ['waitForKey()', 'Wait until a key is pressed'],
    getKeys: ['getKeys()', 'Look at all keys; the list is in key[0] to key[9]'], getState: ['getState()', 'PRESSED, HOLD, RELEASED or IDLE'],
    isPressed: ["isPressed('${1}')", 'True when this key was just pressed'], keyStateChanged: 'keyStateChanged()',
    addEventListener: ['addEventListener(${function})', 'Call a function when a key changes'], setHoldTime: ['setHoldTime(${500})', 'Milliseconds until a key counts as held'],
    setDebounceTime: ['setDebounceTime(${10})', 'Milliseconds between two looks at the keys'], key: 'key[${0}]',
  },
  SevSeg: {
    begin: ['begin(COMMON_CATHODE, ${4}, ${digitPins}, ${segmentPins}, ${true})', 'Display type, number of digits, their pins, and true when the resistors are on the segments'],
    refreshDisplay: ['refreshDisplay()', 'Call it all the time in loop()'], setNumber: ['setNumber(${number}, ${-1})', 'Show a number. The second value: digits after the point'],
    setNumberF: ['setNumberF(${number}, ${1})', 'Show a decimal number with this many digits after the point'], setChars: ['setChars("${text}")', 'Show letters'],
    setBrightness: ['setBrightness(${90})', '0 to 100'], blank: ['blank()', 'All segments off'], setSegments: 'setSegments(${bytes})',
  },
  Adafruit_SSD1306: {
    begin: ['begin(SSD1306_SWITCHCAPVCC, ${0x3C})', 'Start the display. False when there is no memory for it'],
    display: ['display()', 'Show what was drawn. Without it, nothing changes on the screen'], clearDisplay: ['clearDisplay()', 'Wipe the drawing'],
    invertDisplay: ['invertDisplay(${true})', 'Swap light and dark'], dim: ['dim(${true})', 'Less light'], startscrollright: ['startscrollright(${0x00}, ${0x07})', 'The screen runs to the right'],
    startscrollleft: 'startscrollleft(${0x00}, ${0x07})', stopscroll: 'stopscroll()', ...DRAW_DOC,
  },
  GFXcanvas1: DRAW_DOC,
  Adafruit_NeoPixel: {
    begin: ['begin()', 'Get the pin ready, in setup()'], show: ['show()', 'Send the colours to the LEDs. Without it, nothing changes'],
    setPixelColor: ['setPixelColor(${0}, strip.Color(${255}, ${0}, ${0}))', 'Give one LED a colour. The first LED is number 0'],
    fill: ['fill(strip.Color(${255}, ${0}, ${0}))', 'Give all LEDs a colour. You can add the first LED and how many'], clear: ['clear()', 'All LEDs dark'],
    setBrightness: ['setBrightness(${50})', '0 to 255, for all LEDs'], Color: ['Color(${red}, ${green}, ${blue})', 'A colour from red, green and blue, each 0 to 255'],
    ColorHSV: ['ColorHSV(${hue})', 'A colour of the rainbow, 0 to 65535. You can add saturation and brightness'], gamma32: ['gamma32(${color})', 'Makes colours look more natural'],
    rainbow: ['rainbow(${firstHue})', 'All colours of the rainbow over the strip'], numPixels: ['numPixels()', 'How many LEDs there are'], getPixelColor: 'getPixelColor(${0})',
    updateLength: 'updateLength(${8})', setPin: 'setPin(${6})',
  },
  IRrecv: {
    begin: ['begin(${2}, ${ENABLE_LED_FEEDBACK})', 'Start to receive on this pin. The LED on the board blinks with the signal'],
    decode: ['decode()', 'True when a signal has arrived. It is in decodedIRData'], decodedIRData: ['decodedIRData', 'What has arrived: .command is the key'],
    resume: ['resume()', 'Get ready for the next signal'], printIRResultShort: ['printIRResultShort(&Serial)', 'Print what has arrived'],
    printIRSendUsage: 'printIRSendUsage(&Serial)', printIRResultRawFormatted: ['printIRResultRawFormatted(&Serial)', 'Print the times of the signal'], printIRResultMinimal: 'printIRResultMinimal(&Serial)',
    isIdle: ['isIdle()', 'True while no signal is arriving'], start: ['start()', 'Receive again after stop() or tone()'], stop: ['stop()', 'Stop receiving'],
    registerReceiveCompleteCallback: ['registerReceiveCompleteCallback(${function})', 'Call a function when a signal has arrived'], enableIRIn: ['enableIRIn()', 'Start to receive (old style)'],
    blink13: 'blink13(${true})',
  },
  IRData: {
    command: ['command', 'The code of the key, for example 0x1C'], address: ['address', 'The number of the remote'], protocol: ['protocol', 'The language of the remote, for example NEC'],
    flags: ['flags', 'flags & IRDATA_FLAGS_IS_REPEAT is true while a key is held'], decodedRawData: ['decodedRawData', 'The whole signal as one number'], numberOfBits: 'numberOfBits', extra: 'extra',
  },
  decode_results: {
    value: ['value', 'The whole signal as one number'], decode_type: 'decode_type', address: 'address', bits: 'bits', isRepeat: 'isRepeat', overflow: 'overflow', rawbuf: 'rawbuf[${1}]', rawlen: 'rawlen',
  },
  TwoWire: { begin: 'begin()', beginTransmission: 'beginTransmission(${address})', write: 'write(${byte})', endTransmission: 'endTransmission()', requestFrom: 'requestFrom(${address}, ${count})', available: 'available()', read: 'read()' },
  EEPROMClass: {
    read: ['read(${address})', 'Read one byte (0…255)'], write: ['write(${address}, ${value})', 'Write one byte'], update: ['update(${address}, ${value})', 'Write one byte if it changed'],
    get: ['get(${address}, ${variable})', 'Read any variable'], put: ['put(${address}, ${variable})', 'Write any variable'], length: 'length()',
    begin: ['begin(${64})', 'ESP32: how many bytes to use'], commit: ['commit()', 'ESP32: save what was written'],
  },
  Preferences: {
    begin: ['begin("${name}", ${false})', 'Open a group of saved values (true: only read)'], end: 'end()', clear: 'clear()', remove: 'remove("${key}")', isKey: 'isKey("${key}")',
    getInt: 'getInt("${key}", ${0})', putInt: 'putInt("${key}", ${value})', getFloat: 'getFloat("${key}", ${0})', putFloat: 'putFloat("${key}", ${value})',
    getBool: 'getBool("${key}", ${false})', putBool: 'putBool("${key}", ${value})', getString: 'getString("${key}", "${}")', putString: 'putString("${key}", ${text})',
  },
  Ticker: { attach: ['attach(${seconds}, ${function})', 'Call a function every so many seconds'], attach_ms: 'attach_ms(${ms}, ${function})', once: ['once(${seconds}, ${function})', 'Call a function one time, later'], detach: 'detach()' },
  EspClass: { restart: ['restart()', 'Start the sketch again'], getFreeHeap: ['getFreeHeap()', 'Free memory in bytes'], deepSleep: 'deepSleep(${us})' },
};
/** Fields that are objects of a library themselves. */
const FIELD_CLASS = { decodedIRData: 'IRData' };
const OBJECT_DOC = { IrReceiver: 'IR receiver', Serial: 'serial monitor', Wire: 'I2C', EEPROM: 'saved bytes', ESP: 'the chip', Serial1: 'second serial port', Serial2: 'third serial port' };

const TYPES = ['void', 'int', 'long', 'unsigned', 'float', 'double', 'bool', 'boolean', 'byte', 'char', 'word', 'String', 'const', 'static', 'volatile', 'auto', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t'];
const KEYWORDS = ['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'true', 'false', 'sizeof', 'enum', 'struct', 'class', 'public', 'private', 'typedef', 'nullptr', 'this', 'new', 'delete'];
/** The constants to suggest first. */
const CONSTS = ['HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'RISING', 'FALLING', 'CHANGE', 'DEC', 'HEX', 'BIN', 'PI', 'DHT11', 'DHT22'];

const SNIPPETS = [
  snippet('for (int ${i} = 0; ${i} < ${10}; ${i}++) {\n\t${}\n}', { label: 'for', detail: 'loop', type: 'keyword', boost: 2 }),
  snippet('if (${condition}) {\n\t${}\n}', { label: 'if', detail: 'block', type: 'keyword', boost: 2 }),
  snippet('while (${condition}) {\n\t${}\n}', { label: 'while', detail: 'loop', type: 'keyword', boost: 1 }),
  snippet('struct ${Name} {\n\t${int value;}\n};', { label: 'struct', detail: 'your own type', type: 'keyword', boost: 1 }),
  snippet('void setup() {\n\t${}\n}\n\nvoid loop() {\n\t\n}', { label: 'setup/loop', detail: 'sketch skeleton', type: 'keyword' }),
];

/** The sketch without comments and texts, so that words in them are not taken for names. */
const bare = (text) => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*|"(?:[^"\\\n]|\\.)*"/g, ' ');

/** Structs and classes of the sketch: name → names of what is in them. */
function ownTypes(text) {
  const map = new Map();
  for (const m of text.matchAll(/\b(?:struct|class)\s+(\w+)[^;{(]*\{/g)) {
    let depth = 1;
    let i = m.index + m[0].length;
    let top = ''; // the text of the class itself, without the bodies of its functions
    for (; i < text.length && depth; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') depth--;
      else if (depth === 1) top += text[i];
    }
    const names = new Set();
    for (const f of top.replace(/\([^()]*\)/g, '()').matchAll(/\b(\w+)\s*(?:\[[^\]]*\]\s*)*(\(|[;,=])/g)) if (!/^\d/.test(f[1]) && f[1] !== m[1]) names.add(f[1] + (f[2] === '(' ? '()' : ''));
    map.set(m[1], [...names]);
  }
  return map;
}
/** Variables of the sketch that are objects: name → class. */
function objectsIn(text, classes) {
  const map = new Map();
  if (!classes.length) return map;
  for (const m of text.matchAll(new RegExp(`\\b(${classes.join('|')})\\b\\s*[*&]?\\s*(\\w+)`, 'g'))) map.set(m[2], m[1]);
  return map;
}

function identifiersIn(text) {
  const out = new Set();
  for (const m of text.matchAll(/\b(?:int|long|float|double|bool|boolean|byte|char|word|String|auto|unsigned\s+(?:int|long|char)|u?int(?:8|16|32|64)_t|void)\s+[*&]?\s*(\w+)/g)) out.add(m[1]);
  for (const m of text.matchAll(/#define\s+(\w+)/g)) out.add(m[1]);
  return [...out];
}

function arduinoCompletions(ctx, tabs) {
  const line = ctx.state.doc.lineAt(ctx.pos);
  const before = line.text.slice(0, ctx.pos - line.from);
  const known = knownNames();
  const inc = /#include\s*([<"])([\w.]*)$/.exec(before);
  if (inc) {
    const own = Object.keys(tabs).filter((n) => /\.h(pp)?$/.test(n));
    const list = inc[1] === '"' ? own : known.libraries;
    return { from: ctx.pos - inc[2].length, options: list.map((l) => ({ label: l, type: 'namespace', apply: l + (inc[1] === '"' ? '"' : '>') })) };
  }

  const text = bare([ctx.state.doc.toString(), ...Object.values(tabs)].join('\n'));
  const member = /(\w+)(?:\[[^\]]*\])?(\.|->)(\w*)$/.exec(before);
  if (member) {
    const [, name, , partial] = member;
    const own = ownTypes(text);
    const cls = known.objects[name] ?? objectsIn(text, [...known.classes, 'String', ...own.keys()]).get(name) ?? FIELD_CLASS[name];
    if (!cls) return null;
    const docs = LIB_DOC[cls] ?? {};
    const options = own.has(cls)
      ? own.get(cls).map((k) => ({ label: k.replace('()', ''), type: k.endsWith('()') ? 'method' : 'property', apply: k, detail: cls }))
      : known.methods(cls).map((k) => {
          const [snip, info] = [].concat(docs[k] ?? `${k}()`).map((s) => s.replaceAll('strip.', `${name}.`));
          return snippet(snip, { label: k, type: snip.includes('(') ? 'method' : 'property', info, detail: name in known.objects || cls === 'String' ? undefined : cls });
        });
    return { from: ctx.pos - partial.length, options, validFor: /^\w*$/ };
  }

  const word = ctx.matchBefore(/\w+/);
  if (!word || (word.from === word.to && !ctx.explicit)) return null;
  if (/\/\/.*$/.test(before) && !/".*\/\//.test(before)) return null; // inside a comment
  const funcs = known.esp32 ? [...FUNCS.filter(([n]) => !ESP32_FUNCS.some(([m]) => m === n)), ...ESP32_FUNCS] : FUNCS;
  const taken = new Set(funcs.map(([n]) => n));
  const main = new Set(CONSTS);
  const brought = [...text.matchAll(/#include\s*<([\w./]+)>/g)].flatMap((m) => known.broughtBy(m[1])).filter((n) => !known.classes.includes(n) && !(n in known.objects));
  const options = [
    ...funcs.map(([label, snip, info]) => snippet(snip, { label, type: 'function', info, boost: 1 })),
    ...SNIPPETS,
    ...TYPES.map((label) => ({ label, type: 'type' })),
    ...KEYWORDS.map((label) => ({ label, type: 'keyword' })),
    ...known.constants.map((label) => ({ label, type: 'constant', boost: main.has(label) ? 0 : -2 })),
    ...known.functions.filter((n) => !taken.has(n)).map((label) => ({ label, type: 'function', boost: -2 })),
    ...[...new Set(brought)].map((label) => ({ label, type: 'constant' })),
    ...Object.keys(known.objects).map((label) => ({ label, type: 'variable', detail: OBJECT_DOC[label] })),
    ...known.classes.map((label) => ({ label, type: 'class', detail: 'library' })),
    ...[...ownTypes(text).keys()].map((label) => ({ label, type: 'class' })),
    ...identifiersIn(text).filter((n) => !taken.has(n)).map((label) => ({ label, type: 'variable', boost: -1 })),
  ];
  return { from: word.from, options, validFor: /^\w*$/ };
}

// ---------------------------------------------------------------- editor

/**
 * The code of a sketch: sketch.ino and any extra tabs, of which one is on screen.
 * @param parent  element to mount into
 * @param opts    { doc, onChange(), onCheck(result), onRun(), onSave() }
 */
export function createCodeEditor(parent, { doc = '', onChange, onCheck, onRun, onSave } = {}) {
  let lastResult = null;
  let runtimeError = null; // { line, file, message } shown until the code changes
  let lineClick = null; // called with the line number when a line number is clicked
  let onTabs = null; // called when tabs come, go or are switched

  // The tab on screen lives in the view, the others wait here. '' is the sketch itself.
  let open = '';
  let names = [];
  const waiting = new Map();
  const stateOf = (name) => (name === open ? view.state : waiting.get(name));
  const textOf = (name) => stateOf(name).doc.toString();
  const files = () => Object.fromEntries(names.map((n) => [n, textOf(n)]));

  const checkNow = () => {
    lastResult = compile(textOf(''), files());
    onCheck?.(lastResult);
    return lastResult;
  };

  const lint = linter(
    (view) => {
      const res = checkNow();
      const docLines = view.state.doc.lines;
      const diags = [];
      const add = (e, prefix = '') => {
        if ((e.file ?? '') !== open) return;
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
    { delay: 450, needsRefresh: (u) => u.transactions.some((tr) => tr.effects.some((e) => e.is(recheck))) },
  );

  const newState = (text) => EditorState.create({ doc: text, extensions });
  const extensions = [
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
    EditorState.allowMultipleSelections.of(true), // the name in a "for" suggestion is written in three places at once
    dropCursor(),
    indentUnit.of('  '),
    EditorState.tabSize.of(2),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    autocompletion({ override: [(ctx) => arduinoCompletions(ctx, open ? { ...files(), [open]: '', 'sketch.ino': textOf('') } : files())], icons: true, activateOnTypingDelay: 80 }),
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
      if (!u.transactions.some((tr) => tr.annotation(External))) onChange?.();
    }),
  ];
  const view = new EditorView({ parent, state: newState(doc) });
  const lintNow = () => {
    view.dispatch({ effects: recheck.of(null) });
    forceLinting(view);
  };

  function show(name) {
    if (name === open || (name && !names.includes(name))) return;
    waiting.set(open, view.state);
    open = name;
    view.setState(waiting.get(name));
    waiting.delete(name);
    onTabs?.();
    lintNow();
  }

  return {
    view,
    /** The tab on screen: '' for the sketch, or a name such as 'pitches.h'. */
    get open() {
      return open;
    },
    show,
    /** Names of the extra tabs. */
    get names() {
      return [...names];
    },
    /** The extra tabs: { name: text } */
    get files() {
      return files();
    },
    text: textOf,
    /** Adds a tab and opens it. One with this name gets the new text. */
    add(name, text) {
      if (names.includes(name)) this.remove(name);
      names.push(name);
      waiting.set(name, newState(text));
      show(name);
    },
    rename(name, to) {
      names = names.map((n) => (n === name ? to : n));
      if (open === name) open = to;
      else {
        waiting.set(to, waiting.get(name));
        waiting.delete(name);
      }
      onTabs?.();
      lintNow();
    },
    remove(name) {
      if (open === name) show('');
      names = names.filter((n) => n !== name);
      waiting.delete(name);
      onTabs?.();
      lintNow();
    },
    /** Opens another sketch: its text and its extra tabs. */
    load(text, tabs = {}) {
      show('');
      names = Object.keys(tabs);
      waiting.clear();
      for (const n of names) waiting.set(n, newState(tabs[n]));
      onTabs?.();
      this.value = text;
    },
    set onTabs(fn) {
      onTabs = fn;
    },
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
    /** Lights up these line numbers (from 1) of the sketch and dims the others; an empty list clears. */
    spotlight(lines) {
      if (lines.length) show('');
      const effects = [setSpot.of(lines)];
      if (lines.length) effects.push(EditorView.scrollIntoView(view.state.doc.line(Math.min(lines[0], view.state.doc.lines)).from, { y: 'nearest' }));
      view.dispatch({ effects });
    },
    set onLineClick(fn) {
      lineClick = fn;
    },
    /** The sketch itself. */
    get value() {
      return textOf('');
    },
    set value(text) {
      show('');
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: External.of(true) });
      lintNow();
    },
    /** Checks the code now, without waiting for the pause after typing. */
    check: checkNow,
    get result() {
      return lastResult;
    },
    goto(line, col = 1, file = null) {
      show(file ?? '');
      const ln = view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines));
      const pos = ln.from + Math.min(Math.max(0, col - 1), ln.length);
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
      view.focus();
    },
    showRuntimeError(err) {
      runtimeError = err;
      lintNow();
    },
    clearRuntimeError() {
      if (!runtimeError) return;
      runtimeError = null;
      lintNow();
    },
    focus() {
      view.focus();
    },
  };
}
