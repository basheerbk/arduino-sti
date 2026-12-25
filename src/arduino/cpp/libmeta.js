// What the sketch can use besides its own code: library classes, objects like Serial, constants,
// type names and headers, for the Uno and the ESP32.
//
// Functions are described in short: "*pulseIn(u8,u8,u32?):u32" is a function that may take a while
// (*), with an optional last argument, that gives back an unsigned long. "=name" at the end is the
// JavaScript function to call when it is called differently there.
import { T, arr, ptr, fnT, obj, constOf, target, intT, uintT, doubleT } from './types.js';
import { errAt } from './errors.js';
import { LIB_TEXT, textClass } from './libtext.js';

// ---------------------------------------------------------------- types in descriptions

const VOID = T('void');
const WORDS = {
  int: intT, uint: uintT, double: doubleT, long: () => T('i32'), ulong: () => T('u32'), float: () => T('f'),
  // text the C way, and as a String; both arrive as a JavaScript string
  text: () => ({ ...ptr(constOf(T('char'))), asText: true }), str: () => ({ ...T('String') }),
  buf: () => ptr(T('char')), mem: () => ptr(VOID), cmem: () => ptr(constOf(VOID)), chs: () => ({ ...T('char'), asChar: true }), // one character, as text
  fn: () => fnT(VOID, []), fni: () => fnT(VOID, [intT()]), fnp: () => fnT(VOID, [ptr(VOID)]), cmp: () => fnT(intT(), [ptr(constOf(VOID)), ptr(constOf(VOID))]),
};
const cache = [new Map(), new Map()];
/** 'u8', 'cu8*' (const u8*), 'int', 'text', 'Stream'… → type */
export function typeOf(word) {
  const map = cache[+target.wide];
  let t = map.get(word);
  if (!t) {
    if (word.endsWith('*')) {
      const c = word[0] === 'c' && word !== 'char*';
      const to = typeOf(word.slice(c ? 1 : 0, -1));
      t = ptr(c ? constOf(to) : to);
    } else t = WORDS[word]?.() ?? (/^[A-Z]/.test(word) && word !== 'String' ? obj(word) : T(word));
    map.set(word, t);
  }
  return t;
}
/** "*name(u8,int?):u32=js" → { name, js, gen, params: [{ w, opt }], ret } */
export function sig(text) {
  const m = /^(\*?)([\w~]+)\(([^)]*)\)(?::([\w*]+))?(?:=(\w+))?$/.exec(text);
  if (!m) throw new Error(`bad description: ${text}`);
  return {
    name: m[2], js: m[5] ?? m[2], gen: !!m[1], ret: m[4] ?? 'void',
    params: m[3] ? m[3].split(',').map((w) => (w.endsWith('?') ? { w: w.slice(0, -1), opt: true } : { w })) : [],
  };
}
/** Several descriptions → { name: [versions] } */
export function sigs(text) {
  const out = {};
  for (const s of text.trim().split(/\s+/)) {
    if (!s) continue;
    const f = sig(s);
    (out[f.name] ??= []).push(f);
  }
  return out;
}

// ---------------------------------------------------------------- library classes

const PRINT = 'print println write';
/**
 * base: the class it comes from; header: the #include it needs; ctor: its constructors;
 * print: print(), println()… work on it (they become text for its out()).
 */
export const LIB_META = {
  Print: { print: true, inherit: true, ctor: ['()'], sigs: 'availableForWrite():int flush()' },
  Stream: {
    base: 'Print',
    sigs: `available():int read():int peek():int *flush() setTimeout(ulong) getTimeout():ulong *readString():String *readStringUntil(char):String
      *parseInt():long *parseFloat():float *find(text):bool *findUntil(text,text):bool *readBytes(buf,uint):uint *readBytes(u8*,uint):uint
      *readBytesUntil(char,buf,uint):uint *readBytesUntil(char,u8*,uint):uint`,
  },
  HardwareSerial: { base: 'Stream', truth: 'true', sigs: 'begin(ulong,u32?,int?,int?) end() availableForWrite():int setRxBufferSize(uint):uint setDebugOutput(bool) baudRate():u32',
    wide: 'onReceive(fn,bool?) setPins(int,int?,int?,int?):bool setTxBufferSize(uint):uint setRxFIFOFull(u8):bool setRxTimeout(u8):bool updateBaudRate(ulong)' },
  TwoWire: {
    base: 'Stream',
    header: 'Wire.h',
    wide: 'setPins(int,int):bool getClock():u32 setBufferSize(uint):uint setTimeOut(u16)',
    sigs: `begin() begin(int) begin(int,int,u32?):bool end() setClock(ulong) beginTransmission(int) endTransmission(bool?):u8
      requestFrom(int,int,int?):u8 available():int read():int onReceive(fni) onRequest(fn)`,
  },
  Servo: {
    header: 'Servo.h',
    ram: 3,
    ctor: ['()'],
    sigs: 'attach(int,int?,int?):u8 detach() write(int) writeMicroseconds(int) read():int readMicroseconds():int attached():bool',
    wide: 'setPeriodHertz(int)',
  },
  LiquidCrystal_I2C: {
    base: 'Print',
    header: 'LiquidCrystal_I2C.h',
    ram: 24,
    ctor: ['(u8,u8,u8)'],
    sigs: `*init() *begin(u8?,u8?,u8?) clear() home() setCursor(u8,u8) backlight() noBacklight() setBacklight(u8) display() noDisplay() cursor() noCursor()
      cursor_on() cursor_off() blink() noBlink() blink_on() blink_off() scrollDisplayLeft() scrollDisplayRight() leftToRight() rightToLeft()
      autoscroll() noAutoscroll() createChar(u8,u8*) createChar(u8,cu8*) createChar(u8,buf)`,
  },
  DHT: {
    header: 'DHT.h',
    ram: 17,
    ctor: ['(u8,u8,u8?)'],
    sigs: `begin(u8?) *read(bool?):bool *readTemperature(bool?,bool?):float *readHumidity(bool?):float computeHeatIndex(float,float,bool?):float
      *computeHeatIndex(bool?):float=heatIndex convertCtoF(float):float convertFtoC(float):float`,
  },
  Stepper: { header: 'Stepper.h', ram: 26, ctor: ['(int,int,int)', '(int,int,int,int,int)'], sigs: 'setSpeed(long) *step(int) version():int' },
  NewPing: {
    header: 'NewPing.h',
    ram: 21,
    ctor: ['(u8,u8,uint?)'],
    sigs: '*ping(uint?):uint *ping_cm(uint?):ulong *ping_in(uint?):ulong *ping_median(u8?,uint?):ulong convert_cm(uint):uint convert_in(uint):uint',
  },
  EEPROMClass: { header: 'EEPROM.h', sigs: 'read(int):u8 write(int,u8) update(int,u8) length():u16', index: true,
    wide: `begin(uint):bool commit():bool end() readByte(int):u8=read readUChar(int):u8=read readChar(int):i8 readBool(int):bool readShort(int):i16 readUShort(int):u16
      readInt(int):i32=readLong readLong(int):i32 readUInt(int):u32=readULong readULong(int):u32 readLong64(int):i64 readULong64(int):u64 readFloat(int):f readDouble(int):d
      readString(int):String readString(int,buf,uint):uint=readText readBytes(int,mem,uint):uint
      writeByte(int,u8):uint writeUChar(int,u8):uint=writeByte writeChar(int,i8):uint writeBool(int,bool):uint writeShort(int,i16):uint writeUShort(int,u16):uint
      writeInt(int,i32):uint=writeLong writeLong(int,i32):uint writeUInt(int,u32):uint=writeULong writeULong(int,u32):uint writeLong64(int,i64):uint writeULong64(int,u64):uint
      writeFloat(int,f):uint writeDouble(int,d):uint writeString(int,text):uint writeString(int,str):uint writeBytes(int,cmem,uint):uint`,
  },
  EspClass: {
    board: 'esp32',
    sigs: `getChipModel():text getChipRevision():u16 getChipCores():u8 getCpuFreqMHz():u32 getFreeHeap():u32 getHeapSize():u32 getMinFreeHeap():u32
      getMaxAllocHeap():u32 getFlashChipSize():u32 getFlashChipSpeed():u32 getSketchSize():u32 getFreeSketchSpace():u32 getEfuseMac():u64
      getSdkVersion():text getCycleCount():u32 getPsramSize():u32 getFreePsram():u32 *restart() *deepSleep(u32)`,
  },
  Ticker: {
    header: 'Ticker.h',
    board: 'esp32',
    ctor: ['()'],
    sigs: `attach(float,fn) attach_ms(u64,fn) attach_us(u64,fn) once(float,fn) once_ms(u64,fn) once_us(u64,fn) detach() active():bool
      restart(float) restart_ms(u64) restart_us(u64)`,
  },
  Preferences: {
    header: 'Preferences.h',
    board: 'esp32',
    ctor: ['()'],
    sigs: `begin(text,bool?):bool end() clear():bool remove(text):bool isKey(text):bool freeEntries():uint
      putChar(text,i8):uint=put1 putUChar(text,u8):uint=put1 putShort(text,i16):uint=put2 putUShort(text,u16):uint=put2 putInt(text,i32):uint=put4 putUInt(text,u32):uint=put4
      putLong(text,i32):uint=put4 putULong(text,u32):uint=put4 putLong64(text,i64):uint=put8 putULong64(text,u64):uint=put8 putFloat(text,float):uint=put4
      putDouble(text,double):uint=put8 putBool(text,bool):uint=put1 putString(text,text):uint=putText putString(text,str):uint=putText putBytes(text,cmem,uint):uint
      getChar(text,i8?):i8=getNumber getUChar(text,u8?):u8=getNumber getShort(text,i16?):i16=getNumber getUShort(text,u16?):u16=getNumber
      getInt(text,i32?):i32=getNumber getUInt(text,u32?):u32=getNumber getLong(text,i32?):i32=getNumber getULong(text,u32?):u32=getNumber
      getLong64(text,i64?):i64=getNumber getULong64(text,u64?):u64=getNumber getFloat(text,float?):float=getFloat getDouble(text,double?):double=getFloat
      getBool(text,bool?):bool=getFlag getString(text,str?):String=getText getBytes(text,mem,uint):uint getBytesLength(text):uint`,
  },
};
/** Objects that are simply there (once their header is included). */
const OBJECTS = {
  Serial: 'HardwareSerial', Serial0: 'HardwareSerial', Wire: 'TwoWire', EEPROM: 'EEPROMClass', ESP: 'EspClass', Serial1: 'HardwareSerial', Serial2: 'HardwareSerial',
};
const ONLY_ESP32 = new Set(['ESP', 'Serial0', 'Serial1', 'Serial2']);

for (const [name, m] of Object.entries(LIB_META)) {
  m.name = name;
  m.own = sigs(m.sigs ?? '');
  m.ownWide = sigs(m.wide ?? '');
  m.ctors = (m.ctor ?? []).map((c) => sig(`new${c}`));
}
/** The versions of a method, looked up in the class and what it comes from. */
export function methodSigs(name, method) {
  for (let m = LIB_META[name]; m; m = LIB_META[m.base]) {
    const own = (target.wide && Object.hasOwn(m.ownWide, method) && m.ownWide[method]) || (Object.hasOwn(m.own, method) && m.own[method]);
    if (own) return own;
  }
  return null;
}
export const isPrint = (name) => {
  for (let m = LIB_META[name]; m; m = LIB_META[m.base]) if (m.print) return true;
  return false;
};
export function derives(name, base) {
  for (let m = LIB_META[name]; m; m = LIB_META[m.base]) if (m.name === base) return true;
  return false;
}
/** Names of everything a class can do (for "did you mean" and the editor). */
export function methodNames(name) {
  const out = new Set(isPrint(name) ? [...PRINT.split(' '), ...(target.wide ? ['printf'] : [])] : []);
  for (let m = LIB_META[name]; m; m = LIB_META[m.base]) for (const k of [...Object.keys(m.own), ...(target.wide ? Object.keys(m.ownWide) : [])]) out.add(k);
  return [...out, ...(textClass(name) ?? [])];
}

// ---------------------------------------------------------------- constants

const num = (type, list) => Object.fromEntries(Object.entries(list).map(([k, v]) => [k, [v, type]]));
const COMMON = {
  ...num('int', { HIGH: 1, LOW: 0, DEC: 10, HEX: 16, OCT: 8, BIN: 2, LSBFIRST: 0, MSBFIRST: 1, NULL: 0, true: 1, false: 0 }),
  ...num('double', {
    PI: Math.PI, HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI, EULER: Math.E,
    M_PI: Math.PI, M_PI_2: Math.PI / 2, M_PI_4: Math.PI / 4, M_E: Math.E, M_SQRT2: Math.SQRT2, M_LN2: Math.LN2,
  }),
  ...num('f', { NAN: NaN, INFINITY: Infinity, FLT_MAX: 3.4028234663852886e38, FLT_MIN: 1.1754943508222875e-38, FLT_EPSILON: 1.1920928955078125e-7 }),
  ...num('int', { UINT8_MAX: 255, INT8_MAX: 127, INT8_MIN: -128, INT16_MAX: 32767, INT16_MIN: -32768, SCHAR_MAX: 127, SCHAR_MIN: -128, UCHAR_MAX: 255, CHAR_BIT: 8 }),
  ...num('i32', { INT32_MAX: 2147483647, INT32_MIN: -2147483648, LONG_MAX: 2147483647, LONG_MIN: -2147483648 }),
  ...num('u32', { UINT32_MAX: 4294967295, ULONG_MAX: 4294967295 }),
  ...num('i64', { INT64_MAX: 2 ** 63 - 1, INT64_MIN: -(2 ** 63), LLONG_MAX: 2 ** 63 - 1, LLONG_MIN: -(2 ** 63) }),
  ...num('u64', { UINT64_MAX: 2 ** 64, ULLONG_MAX: 2 ** 64 }),
};
delete COMMON.true;
delete COMMON.false;
const CONSTANTS = {
  uno: {
    ...COMMON,
    ...num('int', { INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, LED_BUILTIN: 13, CHANGE: 1, FALLING: 2, RISING: 3, INT_MAX: 32767, INT_MIN: -32768, SHRT_MAX: 32767, SHRT_MIN: -32768 }),
    ...num('int', { DEFAULT: 1, INTERNAL: 3, EXTERNAL: 0, SERIAL_8N1: 6, NUM_DIGITAL_PINS: 20, NUM_ANALOG_INPUTS: 6, RAMEND: 0x8ff, E2END: 0x3ff, NOT_AN_INTERRUPT: -1 }),
    ...num('u16', { UINT16_MAX: 65535, UINT_MAX: 65535, USHRT_MAX: 65535, SIZE_MAX: 65535 }),
    ...num('u8', { A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, SDA: 18, SCL: 19, SS: 10, MOSI: 11, MISO: 12, SCK: 13 }),
    ...num('int', Object.fromEntries(['PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PD0', 'PD1', 'PD2', 'PD3', 'PD4', 'PD5', 'PD6', 'PD7']
      .flatMap((n) => [n, `PORT${n.slice(1)}`, `DD${n.slice(1)}`, `PIN${n.slice(1)}`].map((x) => [x, Number(n[2])])))),
  },
  esp32: {
    ...COMMON,
    ...num('int', {
      INPUT: 1, OUTPUT: 3, PULLUP: 4, INPUT_PULLUP: 5, PULLDOWN: 8, INPUT_PULLDOWN: 9, OPEN_DRAIN: 0x10, OUTPUT_OPEN_DRAIN: 0x13, ANALOG: 0xc0,
      RISING: 1, FALLING: 2, CHANGE: 3, ONLOW: 4, ONHIGH: 5, INT_MAX: 2147483647, INT_MIN: -2147483648, SHRT_MAX: 32767, SHRT_MIN: -32768,
      UINT16_MAX: 65535, USHRT_MAX: 65535, SERIAL_8N1: 0x800001c, pdTRUE: 1, pdFALSE: 0, pdPASS: 1, pdFAIL: 0, errQUEUE_FULL: 0, errQUEUE_EMPTY: 0, tskIDLE_PRIORITY: 0, tskNO_AFFINITY: 0x7fffffff,
      ESP_SLEEP_WAKEUP_UNDEFINED: 0, ESP_SLEEP_WAKEUP_ALL: 1, ESP_SLEEP_WAKEUP_EXT0: 2, ESP_SLEEP_WAKEUP_EXT1: 3, ESP_SLEEP_WAKEUP_TIMER: 4, ESP_SLEEP_WAKEUP_TOUCHPAD: 5,
      ESP_SLEEP_WAKEUP_ULP: 6, ESP_EXT1_WAKEUP_ALL_LOW: 0, ESP_EXT1_WAKEUP_ANY_HIGH: 1,
      ESP_RST_UNKNOWN: 0, ESP_RST_POWERON: 1, ESP_RST_EXT: 2, ESP_RST_SW: 3, ESP_RST_PANIC: 4, ESP_RST_INT_WDT: 5, ESP_RST_TASK_WDT: 6, ESP_RST_WDT: 7, ESP_RST_DEEPSLEEP: 8,
      ESP_RST_BROWNOUT: 9, ESP_RST_SDIO: 10,
      eNoAction: 0, eSetBits: 1, eIncrement: 2, eSetValueWithOverwrite: 3, eSetValueWithoutOverwrite: 4, eRunning: 0, eReady: 1, eBlocked: 2, eSuspended: 3, eDeleted: 4, ADC_0db: 0, ADC_2_5db: 1, ADC_6db: 2, ADC_11db: 3,
      ...Object.fromEntries(['C', 'Cs', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'Bb', 'B'].map((n, i) => [`NOTE_${n}`, i])),
      ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`GPIO_NUM_${i}`, i])),
      ...Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`BIT${i}`, 2 ** i])),
      configMAX_PRIORITIES: 25, CONFIG_ARDUINO_RUNNING_CORE: 1, ARDUINO_RUNNING_CORE: 1, NOT_AN_INTERRUPT: -1, EXIT_SUCCESS: 0,
    }),
    ...num('u32', { BIT31: 2147483648, UINT_MAX: 4294967295, SIZE_MAX: 4294967295, portMAX_DELAY: 4294967295, portTICK_PERIOD_MS: 1, portTICK_RATE_MS: 1, configTICK_RATE_HZ: 1000 }),
    ...num('double', { DBL_MAX: Number.MAX_VALUE, DBL_EPSILON: Number.EPSILON }),
    ...num('u8', {
      LED_BUILTIN: 2, A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35, A10: 4, A11: 0, A12: 2, A13: 15, A14: 13, A15: 12, A16: 14, A17: 27, A18: 25, A19: 26,
      T0: 4, T1: 0, T2: 2, T3: 15, T4: 13, T5: 12, T6: 14, T7: 27, T8: 33, T9: 32, SDA: 21, SCL: 22, SS: 5, MOSI: 23, MISO: 19, SCK: 18, TX: 1, RX: 3, TX1: 27, RX1: 26, TX2: 17, RX2: 16, DAC1: 25, DAC2: 26, BOOT_PIN: 0,
    }),
  },
};
/** Values that come with a library. */
const LIB_CONSTANTS = {
  'DHT.h': num('u8', { DHT11: 11, DHT12: 12, DHT21: 21, DHT22: 22, AM2301: 21 }),
  'NewPing.h': num('int', { US_ROUNDTRIP_CM: 57, US_ROUNDTRIP_IN: 146, NO_ECHO: 0, MAX_SENSOR_DISTANCE: 500 }),
};
/** Pin registers of the Uno: port B is pins 8 to 13, C is A0 to A5, D is pins 0 to 7. */
export const REGISTERS = new Set(['B', 'C', 'D'].flatMap((p) => [`PORT${p}`, `DDR${p}`, `PIN${p}`]));
const TIMER_REGISTERS = /^(TCCR[0-2][ABC]?|TCNT[0-2][HL]?|OCR[0-2][ABHL]{0,2}|TIMSK[0-2]|TIFR[0-2]|ICR1[HL]?|ADCSRA|ADCSRB|ADMUX|ADC[HL]?|ADCW|ASSR|EIMSK|EICRA|EIFR|PCICR|PCIFR|PCMSK[0-2]|UBRR0[HL]?|UCSR0[ABC]|UDR0|SPCR|SPSR|SPDR|SMCR|MCUCR|MCUSR|PRR|SREG|WDTCSR|GTCCR)$/;

// ---------------------------------------------------------------- headers

const NONE = [];
const HEADERS = {
  'Arduino.h': NONE, 'math.h': NONE, 'cmath': NONE, 'stdlib.h': NONE, 'cstdlib': NONE, 'string.h': NONE, 'cstring': NONE, 'stdio.h': NONE, 'cstdio': NONE,
  'stdint.h': NONE, 'cstdint': NONE, 'stddef.h': NONE, 'cstddef': NONE, 'stdbool.h': NONE, 'stdarg.h': NONE, 'cstdarg': NONE, 'ctype.h': NONE, 'cctype': NONE, 'limits.h': NONE,
  'climits': NONE, 'float.h': NONE, 'inttypes.h': NONE, 'assert.h': NONE, 'Print.h': NONE, 'Stream.h': NONE, 'WString.h': NONE, 'HardwareSerial.h': NONE, 'binary.h': NONE,
  'Wire.h': ['TwoWire'], 'Servo.h': ['Servo'], 'LiquidCrystal_I2C.h': ['LiquidCrystal_I2C'], 'DHT.h': ['DHT'], 'DHT_U.h': NONE, 'Adafruit_Sensor.h': NONE,
  'Stepper.h': ['Stepper'], 'NewPing.h': ['NewPing'], 'EEPROM.h': ['EEPROMClass'],
  // sketches for displays include these too, although a display on I2C doesn't need them
  'SPI.h': NONE, 'Adafruit_I2CDevice.h': NONE, 'Adafruit_SPIDevice.h': NONE, 'gfxfont.h': NONE,
  ...Object.fromEntries(Object.keys(LIB_TEXT).map((h) => [h, NONE])),
};
const UNO_HEADERS = {
  'avr/pgmspace.h': NONE, 'avr/io.h': NONE, 'avr/interrupt.h': NONE, 'avr/power.h': NONE, 'util/delay.h': NONE, 'util/atomic.h': NONE, 'pins_arduino.h': NONE,
};
const ESP32_HEADERS = {
  'ESP32Servo.h': ['Servo'], 'Preferences.h': ['Preferences'], 'pgmspace.h': NONE, 'avr/pgmspace.h': NONE, 'functional': NONE, 'algorithm': NONE, 'esp_system.h': NONE,
  'freertos/FreeRTOS.h': NONE, 'freertos/task.h': NONE, 'freertos/queue.h': NONE, 'freertos/semphr.h': NONE, 'freertos/event_groups.h': NONE, 'freertos/timers.h': NONE, 'esp_task_wdt.h': NONE,
  'Ticker.h': ['Ticker'], 'FunctionalInterrupt.h': NONE, 'driver/rtc_io.h': NONE, 'soc/soc_caps.h': NONE, 'esp_mac.h': NONE, 'rom/ets_sys.h': NONE, 'esp32-hal-ledc.h': NONE, 'driver/gpio.h': NONE,
  'esp_sleep.h': NONE, 'driver/adc.h': NONE, 'esp_timer.h': NONE, 'soc/soc.h': NONE, 'soc/rtc_cntl_reg.h': NONE,
};
/** A library that brings another one with it. */
const BRINGS = { 'LiquidCrystal_I2C.h': 'Wire.h', 'ESP32Servo.h': 'Servo.h' };
const headers = () => (target.wide ? { ...HEADERS, ...ESP32_HEADERS } : { ...HEADERS, ...UNO_HEADERS });
/** The libraries of a board, for messages and the editor. */
export const kitLibraries = (esp32) => [esp32 ? 'ESP32Servo.h' : 'Servo.h', 'LiquidCrystal_I2C.h', 'DHT.h', 'Stepper.h', 'NewPing.h', 'Keypad.h', 'SevSeg.h', 'Adafruit_SSD1306.h', 'Adafruit_NeoPixel.h', 'IRremote.hpp', 'Wire.h', 'EEPROM.h', ...(esp32 ? ['Preferences.h', 'Ticker.h'] : [])];

/** Things that exist on the real boards, but not in the simulator. */
const NOT_HERE = [
  [/^(vTask|uxTask|xTask|eTask|xQueue|xSemaphore|xEvent|xTimer|vSemaphore|uxQueue|xStream|xMessage)/, "'$' (FreeRTOS) isn't available in the simulator"],
  [/^(WiFi|WebServer|HTTPClient|WiFiClient|WiFiMulti|NetworkClient|MDNS|PubSubClient)/, "'$' isn't available in the simulator yet"],
  [/^(BluetoothSerial|BLE)/, "'$' (Bluetooth) isn't available in the simulator"],
  [/^(ISR|wdt_|set_sleep_mode|sleep_)/, "'$' isn't available in the simulator — use attachInterrupt() or millis()"],
  [/^(SPI|SD|Tone|Keyboard|Mouse|SoftwareSerial)$/, "'$' isn't available in the simulator"],
  [/^(IrSender|IRsend)$/, "'$' isn't available in the simulator: it can receive the signals of the IR remote, but it can't send any"],
];


// ---------------------------------------------------------------- type names

function baseTypes() {
  const w = target.wide;
  const t = {
    String: T('String'), byte: T('u8'), boolean: T('bool'), word: uintT(), size_t: uintT(), ssize_t: intT(), ptrdiff_t: intT(), uintptr_t: uintT(), intptr_t: intT(),
    uint8_t: T('u8'), int8_t: T('i8'), uint16_t: T('u16'), int16_t: T('i16'), uint32_t: T('u32'), int32_t: T('i32'), uint64_t: T('u64'), int64_t: T('i64'),
    uint_fast8_t: T(w ? 'u32' : 'u8'), int_fast8_t: T(w ? 'i32' : 'i8'), uint_least8_t: T('u8'), float_t: T('f'), double_t: doubleT(), time_t: T(w ? 'i64' : 'u32'),
    u_int8_t: T('u8'), u_int16_t: T('u16'), u_int32_t: T('u32'), uint: uintT(), va_list: T('va_list'), __FlashStringHelper: T('char'), nullptr_t: T('null'),
    Print: obj('Print'), Stream: obj('Stream'), HardwareSerial: obj('HardwareSerial'),
  };
  if (w) {
    Object.assign(t, {
      esp_err_t: T('i32'), TickType_t: T('u32'), BaseType_t: T('i32'), UBaseType_t: T('u32'), TaskHandle_t: ptr(VOID), QueueHandle_t: ptr(VOID), SemaphoreHandle_t: ptr(VOID),
      xTaskHandle: ptr(VOID), xQueueHandle: ptr(VOID), xSemaphoreHandle: ptr(VOID), EventGroupHandle_t: ptr(VOID), EventBits_t: T('u32'), TimerHandle_t: ptr(VOID),
      TimerCallbackFunction_t: fnT(VOID, [ptr(VOID)]), eTaskState: T('i32'), eNotifyAction: T('i32'), StackType_t: T('u8'),
      TaskFunction_t: fnT(VOID, [ptr(VOID)]), portMUX_TYPE: T('i32'), hw_timer_t: VOID, gpio_num_t: T('i32'), touch_value_t: T('u16'), esp_sleep_wakeup_cause_t: T('i32'), esp_sleep_source_t: T('i32'), esp_reset_reason_t: T('i32'), note_t: T('i32'), adc_attenuation_t: T('i32'),
    });
  }
  return t;
}

// ---------------------------------------------------------------- everything together, for one translation

const DIRECT = { __FlashStringHelper: true };
/** Names the preprocessor knows from the start. */
function boardMacros() {
  const m = new Map();
  const add = (name, text, params = null) => m.set(name, { text, params, variadic: false, line: 1, f: 0, raws: [] });
  add('ARDUINO', '10819');
  add('IRAM_ATTR', '');
  add('ICACHE_RAM_ATTR', '');
  add('PROGMEM_', '');
  // PRIu32 and friends: the printf letters for numbers of a fixed size
  for (const [bits, size] of [[8, target.wide ? '' : 'hh'], [16, target.wide ? '' : 'h'], [32, 'l'], ...(target.wide ? [[64, 'll']] : [])]) {
    for (const c of 'diuxXo') add(`PRI${c}${bits}`, `"${size}${c}"`);
  }
  add('__cplusplus', target.wide ? '202302L' : '201103L');
  if (target.wide) {
    add('ESP32', '1');
    add('ARDUINO_ARCH_ESP32', '1');
    add('ESP_PLATFORM', '1');
    add('ARDUINO_ESP32_DEV', '1');
    add('CONFIG_IDF_TARGET_ESP32', '1');
    add('CONFIG_IDF_TARGET', '"esp32"');
    add('F_CPU', '240000000L');
    add('ESP_ARDUINO_VERSION_MAJOR', '3');
    add('ESP_ARDUINO_VERSION_MINOR', '3');
    add('ESP_ARDUINO_VERSION_PATCH', '12');
    add('ESP_ARDUINO_VERSION_VAL', '((major << 16) | (minor << 8) | (patch))', ['major', 'minor', 'patch']);
    add('ESP_ARDUINO_VERSION', 'ESP_ARDUINO_VERSION_VAL(3, 3, 12)');
    add('ESP_IDF_VERSION_MAJOR', '5');
    add('ESP_IDF_VERSION_VAL', '((major << 16) | (minor << 8) | (patch))', ['major', 'minor', 'patch']);
    add('ESP_IDF_VERSION', 'ESP_IDF_VERSION_VAL(5, 5, 1)');
    add('ESP_OK', '0');
    add('ESP_FAIL', '-1');
    add('DRAM_ATTR', '');
    add('ARDUINO_ISR_ATTR', '');
    add('RTC_NOINIT_ATTR', 'RTC_DATA_ATTR');
    add('portMUX_INITIALIZER_UNLOCKED', '0');
    add('SET_LOOP_TASK_STACK_SIZE', '', ['size']);
    add('BIT', '(1UL<<(nr))', ['nr']);
    add('pdTICKS_TO_MS', '((uint32_t)(ticks))', ['ticks']);
    add('digitalPinIsValid', '((p) >= 0 && (p) < 40 && (p) != 24 && ((p) < 28 || (p) > 31))', ['p']);
    add('digitalPinCanOutput', '(digitalPinIsValid(p) && (p) < 34)', ['p']);
  } else {
    add('__AVR__', '1');
    add('__AVR_ATmega328P__', '1');
    add('ARDUINO_ARCH_AVR', '1');
    add('ARDUINO_AVR_UNO', '1');
    add('F_CPU', '16000000L');
  }
  return m;
}

export class Env {
  /** builtins: the functions of this board; others: the ones of the other board. */
  constructor(builtins, others) {
    this.builtins = builtins;
    this.others = others;
    this.includes = new Set();
    this.constants = { ...CONSTANTS[target.wide ? 'esp32' : 'uno'] };
    this.types = new Map(Object.entries(baseTypes()));
    this.macros = boardMacros();
    this.headers = headers();
  }

  // ---------- for the preprocessor

  isConstant(name) {
    return Object.hasOwn(this.constants, name) && (this.constants[name][1] !== 'u8' || name === 'LED_BUILTIN');
  }
  constant(name) {
    return Object.hasOwn(this.constants, name) ? this.constants[name][0] : undefined;
  }
  hasHeader(name) {
    return Object.hasOwn(this.headers, name);
  }
  header(name, tok) {
    if (!this.hasHeader(name)) {
      const same = Object.keys(this.headers).find((h) => h.toLowerCase() === name.toLowerCase());
      if (same) throw errAt(`"${name}" was not found — did you mean <${same}>? (small and capital letters matter)`, tok);
      const esp = !target.wide && Object.hasOwn(ESP32_HEADERS, name);
      if (esp || (!target.wide && /^(WiFi|WebServer|HTTPClient|ESP|esp_|driver\/|freertos\/)/.test(name))) throw errAt(`"${name}" is only for the ESP32 — this project uses an Arduino Uno`, tok);
      if (target.wide && Object.hasOwn(UNO_HEADERS, name)) throw errAt(`"${name}" is only for the Arduino Uno — this project uses an ESP32`, tok);
      const font = /^Fonts\/(\w+\.h)$/.exec(name)?.[1];
      if (font) throw errAt(`the fonts of Adafruit_GFX aren't in the simulator. Add a tab named ${font} and paste the text of that file into it (it is in the Fonts folder of the library).`, tok);
      const kit = kitLibraries(target.wide).join(', ');
      throw errAt(`"${name}" isn't available in the simulator. These libraries are: ${kit}. If it is a file of your own, add a tab with that name.`, tok);
    }
    for (let h = name; h && !this.includes.has(h); h = BRINGS[h]) {
      this.includes.add(h);
      for (const c of this.headers[h]) this.types.set(c, obj(c));
      Object.assign(this.constants, LIB_CONSTANTS[h]);
    }
    return LIB_TEXT[name] ?? null;
  }

  // ---------- for the parser and the generator

  /** What to tell somebody who uses a name of a library without its #include. */
  missing(name) {
    const m = Object.hasOwn(LIB_META, name) ? LIB_META[name] : Object.hasOwn(OBJECTS, name) ? LIB_META[OBJECTS[name]] : null;
    if (m?.header && !this.includes.has(m.header) && !(target.wide && name === 'Servo' && this.includes.has('ESP32Servo.h'))) return `'${name}' was not declared — add #include <${m.header}>`;
    if (!target.wide && (ONLY_ESP32.has(name) || m?.board === 'esp32')) return `'${name}' is only on the ESP32 — this project uses an Arduino Uno`;
    for (const [h, list] of Object.entries(LIB_CONSTANTS)) if (Object.hasOwn(list, name) && !this.includes.has(h)) return `'${name}' was not declared — add #include <${h}>`;
    for (const [h, lib] of Object.entries(LIB_TEXT)) if (lib.names.includes(name) && !this.includes.has(h)) return `'${name}' was not declared — add #include <${h}>`;
    if (!target.wide && TIMER_REGISTERS.test(name)) return `the register ${name} isn't simulated — use millis(), tone(), analogWrite() or attachInterrupt() instead`;
    if (target.wide && REGISTERS.has(name)) return `'${name}' is only on the Arduino Uno — use digitalWrite() on an ESP32`;
    if (!target.wide && Object.hasOwn(CONSTANTS.esp32, name) && !Object.hasOwn(this.constants, name)) return `'${name}' is only on the ESP32 — this project uses an Arduino Uno`;
    if (target.wide && Object.hasOwn(CONSTANTS.uno, name) && !Object.hasOwn(this.constants, name)) return `'${name}' is only on the Arduino Uno — this project uses an ESP32`;
    if (Object.hasOwn(this.others, name)) return target.wide ? `'${name}()' is only on the Arduino Uno — this project uses an ESP32` : `'${name}()' is only on the ESP32 — this project uses an Arduino Uno`;
    for (const [re, what] of NOT_HERE) if (re.test(name)) return what.replace('$', name);
    return null;
  }
  stdFunction(name) {
    return Object.hasOwn(this.builtins, name);
  }
  /** Constant or object with this name: { t, v } or { t, c } or { t, reg }, or null. */
  value(name) {
    if (Object.hasOwn(this.constants, name)) {
      const [v, w] = this.constants[name];
      return { v, t: typeOf(w) };
    }
    if (Object.hasOwn(OBJECTS, name)) {
      const m = LIB_META[OBJECTS[name]];
      if (m.header && !this.includes.has(m.header)) return null;
      if (!target.wide && ONLY_ESP32.has(name)) return null;
      return { c: `$.${name}`, t: obj(OBJECTS[name]) };
    }
    if (!target.wide && REGISTERS.has(name)) return { reg: name, t: T('u8') };
    return null;
  }
  names() {
    return [...Object.keys(this.constants), ...Object.keys(this.builtins), ...Object.keys(OBJECTS).filter((n) => this.value(n))];
  }
  meta(name) {
    return LIB_META[name];
  }
  derives(name, base) {
    return derives(name, base);
  }
}

// ---------------------------------------------------------------- for the editor

export const constantNames = (esp32) => [...Object.keys(CONSTANTS[esp32 ? 'esp32' : 'uno']), ...Object.values(LIB_CONSTANTS).flatMap((c) => Object.keys(c))];
/** Classes a sketch can make objects of, and the objects that are already there → their class. */
export const libraryClasses = (esp32) => [
  ...Object.values(LIB_META).filter((m) => m.header && m.ctor && (esp32 || m.board !== 'esp32')).map((m) => m.name),
  ...Object.values(LIB_TEXT).flatMap((lib) => Object.keys(lib.classes)),
];
export const readyObjects = (esp32) => ({ ...Object.fromEntries(Object.entries(OBJECTS).filter(([n]) => esp32 || !ONLY_ESP32.has(n))), ...Object.assign({}, ...Object.values(LIB_TEXT).map((lib) => lib.objects)) });
export { DIRECT, arr };
