// Libraries that are C++ themselves. At the #include their text becomes part of the sketch, the
// way the real compiler does it, so everything about them works like a class of your own: they can
// be inherited from, their fields can be read, and their memory is counted.
//
// The functions and the behaviour are those of the real libraries. The code here is our own; what
// libs/ holds comes from the libraries themselves.
//   names: what a sketch gets from it, for "add #include <…>"
//   classes: what the editor suggests after the dot
//   objects: objects that are already there, and their class

import { GFX, SSD1306 } from './libs/adafruit.js';
import { IRREMOTE, IRREMOTE_OLD } from './libs/irremote.js';

const KEYPAD = `
#define OPEN LOW
#define CLOSED HIGH
#define LIST_MAX 10
#define MAPSIZE 10
#define makeKeymap(x) ((char*)x)

typedef char KeypadEvent;
typedef enum { IDLE, PRESSED, HOLD, RELEASED } KeyState;
const char NO_KEY = '\\0';

class Key {
public:
  char kchar;
  int kcode;
  KeyState kstate;
  boolean stateChanged;
  Key() : kchar(NO_KEY), kcode(-1), kstate(IDLE), stateChanged(false) {}
  Key(char userKeyChar) : kchar(userKeyChar), kcode(-1), kstate(IDLE), stateChanged(false) {}
  void key_update(char userKeyChar, KeyState userState, boolean userStatus) {
    kchar = userKeyChar;
    kstate = userState;
    stateChanged = userStatus;
  }
};

typedef struct {
  byte rows;
  byte columns;
} KeypadSize;

class Keypad : public Key {
public:
  uint bitMap[MAPSIZE];
  Key key[LIST_MAX];
  unsigned long holdTimer;

  Keypad(char *userKeymap, byte *row, byte *col, byte numRows, byte numCols) {
    rowPins = row;
    columnPins = col;
    sizeKpd.rows = numRows;
    sizeKpd.columns = numCols;
    begin(userKeymap);
    setDebounceTime(10);
    setHoldTime(500);
    listener = 0;
    startTime = 0;
    single_key = false;
  }
  virtual void pin_mode(byte pinNum, byte mode) { pinMode(pinNum, mode); }
  virtual void pin_write(byte pinNum, boolean level) { digitalWrite(pinNum, level); }
  virtual int pin_read(byte pinNum) { return digitalRead(pinNum); }

  void begin(char *userKeymap) { keymap = userKeymap; }
  void setDebounceTime(uint debounce) { debounceTime = debounce < 1 ? 1 : debounce; }
  void setHoldTime(uint hold) { holdTime = hold; }
  void addEventListener(void (*function)(char)) { listener = function; }

  char getKey() {
    single_key = true;
    if (getKeys() && key[0].stateChanged && key[0].kstate == PRESSED) return key[0].kchar;
    single_key = false;
    return NO_KEY;
  }
  bool getKeys() {
    if (millis() - startTime <= debounceTime) return false;
    scan();
    bool news = false;
    for (byte i = 0; i < LIST_MAX; i++) {
      if (key[i].kstate == IDLE) {
        key[i].kchar = NO_KEY;
        key[i].kcode = -1;
        key[i].stateChanged = false;
      }
    }
    int code = 0;
    for (byte r = 0; r < sizeKpd.rows; r++) {
      for (byte c = 0; c < sizeKpd.columns; c++, code++) {
        boolean down = bitRead(bitMap[r], c);
        int i = findInList(code);
        if (i < 0 && down) {
          i = findInList(NO_KEY);
          if (i >= 0) {
            key[i].kchar = keymap[code];
            key[i].kcode = code;
          }
        }
        if (i >= 0) advance(i, down);
      }
    }
    for (byte i = 0; i < LIST_MAX; i++) if (key[i].stateChanged) news = true;
    startTime = millis();
    return news;
  }
  KeyState getState() { return key[0].kstate; }
  bool keyStateChanged() { return key[0].stateChanged; }
  byte numKeys() { return LIST_MAX; }
  bool isPressed(char keyChar) {
    for (byte i = 0; i < LIST_MAX; i++) {
      if (key[i].kchar == keyChar && key[i].kstate == PRESSED && key[i].stateChanged) return true;
    }
    return false;
  }
  char waitForKey() {
    char k = NO_KEY;
    while (k == NO_KEY) k = getKey();
    return k;
  }
  int findInList(char keyChar) {
    for (byte i = 0; i < LIST_MAX; i++) if (key[i].kchar == keyChar) return i;
    return -1;
  }
  int findInList(int keyCode) {
    for (byte i = 0; i < LIST_MAX; i++) if (key[i].kcode == keyCode) return i;
    return -1;
  }

private:
  unsigned long startTime;
  char *keymap;
  byte *rowPins;
  byte *columnPins;
  KeypadSize sizeKpd;
  uint debounceTime;
  uint holdTime;
  bool single_key;
  void (*listener)(char);

  // One column after the other is LOW; a row that reads LOW then has a pressed key in it.
  void scan() {
    for (byte r = 0; r < sizeKpd.rows; r++) pin_mode(rowPins[r], INPUT_PULLUP);
    for (byte c = 0; c < sizeKpd.columns; c++) {
      pin_mode(columnPins[c], OUTPUT);
      pin_write(columnPins[c], LOW);
      for (byte r = 0; r < sizeKpd.rows; r++) bitWrite(bitMap[r], c, !pin_read(rowPins[r]));
      pin_write(columnPins[c], HIGH);
      pin_mode(columnPins[c], INPUT);
    }
  }
  void advance(byte i, boolean down) {
    KeyState next = key[i].kstate;
    if (next == RELEASED) next = IDLE;
    else if (next == IDLE) {
      if (down) next = PRESSED;
    } else if (next == PRESSED && millis() - holdTimer > holdTime) next = HOLD;
    else if (!down) next = RELEASED;
    key[i].stateChanged = next != key[i].kstate;
    if (!key[i].stateChanged) return;
    key[i].kstate = next;
    // with getKey() only the first key counts, with getKeys() all of them
    if (listener && (!single_key || i == 0)) listener(key[i].kchar);
    if (next == PRESSED) holdTimer = millis();
  }
};
`;

const SEVSEG = `
#ifndef MAXNUMDIGITS
#define MAXNUMDIGITS 8
#endif
#define COMMON_CATHODE 0
#define COMMON_ANODE 1
#define N_TRANSISTORS 2
#define P_TRANSISTORS 3
#define NP_COMMON_CATHODE 1
#define NP_COMMON_ANODE 0

static const int32_t sevSegTens[] = { 1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000, 1000000000 };
static const int32_t sevSegSixteens[] = { 1, 0x10, 0x100, 0x1000, 0x10000, 0x100000, 0x1000000, 0x10000000 };
// Bit 0 is segment A, bit 6 is G, bit 7 is the point: 0-9, A-Z, nothing, dash, point, degree, underscore
static const uint8_t sevSegShapes[] = {
  0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F,
  0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71, 0x3D, 0x76, 0x30, 0x0E, 0x76, 0x38, 0x00,
  0x54, 0x3F, 0x73, 0x67, 0x50, 0x6D, 0x78, 0x3E, 0x3E, 0x00, 0x76, 0x6E, 0x5B,
  0x00, 0x40, 0x80, 0x63, 0x08
};

class SevSeg {
public:
  SevSeg() : ledOnTime(2000), waitOffTime(0), waitOffActive(false), numDigits(0), prevUpdateIdx(0), prevUpdateTime(0), resOnSegments(0), updateWithDelays(0) {}

  void begin(uint8_t hardwareConfig, uint8_t numDigitsIn, const uint8_t digitPinsIn[], const uint8_t segmentPinsIn[],
             bool resOnSegmentsIn = 0, bool updateWithDelaysIn = 0, bool leadingZerosIn = 0, bool disableDecPoint = 0) {
    resOnSegments = resOnSegmentsIn;
    updateWithDelays = updateWithDelaysIn;
    leadingZeros = leadingZerosIn;
    numDigits = numDigitsIn > MAXNUMDIGITS ? MAXNUMDIGITS : numDigitsIn;
    numSegments = disableDecPoint ? 7 : 8;
    digitOnVal = hardwareConfig == COMMON_ANODE || hardwareConfig == N_TRANSISTORS ? HIGH : LOW;
    segmentOnVal = hardwareConfig == COMMON_CATHODE || hardwareConfig == N_TRANSISTORS ? HIGH : LOW;
    digitOffVal = !digitOnVal;
    segmentOffVal = !segmentOnVal;
    for (uint8_t i = 0; i < numDigits; i++) digitPins[i] = digitPinsIn[i];
    for (uint8_t i = 0; i < numSegments; i++) segmentPins[i] = segmentPinsIn[i];
    for (uint8_t i = 0; i < numDigits; i++) {
      pinMode(digitPins[i], OUTPUT);
      digitalWrite(digitPins[i], digitOffVal);
    }
    for (uint8_t i = 0; i < numSegments; i++) {
      pinMode(segmentPins[i], OUTPUT);
      digitalWrite(segmentPins[i], segmentOffVal);
    }
    blank();
  }
  // Lights one segment (or one digit) at a time; call it again and again.
  void refreshDisplay() {
    uint8_t steps = resOnSegments ? numDigits : numSegments;
    if (updateWithDelays) {
      for (uint8_t i = 0; i < steps; i++) {
        lightUp(i);
        delayMicroseconds(ledOnTime);
        goDark(i);
        if (waitOffTime) delayMicroseconds(waitOffTime);
      }
      return;
    }
    uint32_t us = micros();
    if (us - prevUpdateTime < (waitOffActive ? waitOffTime : ledOnTime)) return;
    prevUpdateTime = us;
    if (!waitOffActive) {
      goDark(prevUpdateIdx);
      if (waitOffTime) {
        waitOffActive = true;
        return;
      }
    }
    waitOffActive = false;
    prevUpdateIdx++;
    if (prevUpdateIdx >= steps) prevUpdateIdx = 0;
    lightUp(prevUpdateIdx);
  }
  void setBrightness(int16_t brightness) {
    brightness = constrain(brightness, -200, 200);
    if (brightness > 0) {
      ledOnTime = map(brightness, 0, 100, 1, 2000);
      waitOffTime = 0;
      waitOffActive = false;
    } else {
      ledOnTime = 0;
      waitOffTime = map(brightness, 0, -100, 1, 2000);
    }
  }
  void setNumber(int32_t numToShow, int8_t decPlaces = -1, bool hex = 0) {
    const int32_t *steps = hex ? sevSegSixteens : sevSegTens;
    uint8_t shown[MAXNUMDIGITS];
    uint8_t first = 0;
    if (numToShow > steps[numDigits] - 1 || numToShow < -(steps[numDigits - 1] - 1)) {
      for (uint8_t i = 0; i < numDigits; i++) shown[i] = 37;
    } else {
      if (numToShow < 0) {
        shown[0] = 37;
        numToShow = -numToShow;
        first = 1;
      }
      for (uint8_t i = first; i < numDigits; i++) {
        int32_t step = steps[numDigits - 1 - i];
        shown[i] = numToShow / step;
        numToShow -= shown[i] * step;
      }
      if (!leadingZeros) {
        int8_t point = decPlaces < 0 ? 0 : decPlaces;
        for (int8_t i = first; i < numDigits - 1 - point && shown[i] == 0; i++) shown[i] = 36;
      }
    }
    for (uint8_t i = 0; i < numDigits; i++) {
      digitCodes[i] = sevSegShapes[shown[i]];
      if (decPlaces >= 0 && i == numDigits - 1 - decPlaces) digitCodes[i] |= 0x80;
    }
  }
  void setNumberF(float numToShow, int8_t decPlaces = -1, bool hex = 0) {
    int8_t places = constrain(decPlaces, 0, MAXNUMDIGITS);
    numToShow = numToShow * (hex ? sevSegSixteens[places] : sevSegTens[places]);
    numToShow += numToShow >= 0.0 ? 0.5 : -0.5;
    setNumber((int32_t)numToShow, decPlaces, hex);
  }
  void setSegments(const uint8_t segs[]) {
    for (uint8_t i = 0; i < numDigits; i++) digitCodes[i] = segs[i];
  }
  void getSegments(uint8_t segs[]) {
    for (uint8_t i = 0; i < numDigits; i++) segs[i] = digitCodes[i];
  }
  void setSegmentsDigit(const uint8_t digitNum, const uint8_t segs) {
    if (digitNum < numDigits) digitCodes[digitNum] = segs;
  }
  void setChars(const char str[]) {
    for (uint8_t i = 0; i < numDigits; i++) digitCodes[i] = 0;
    uint8_t at = 0;
    for (uint8_t i = 0; i < numDigits && str[at] != '\\0'; i++) {
      char c = str[at++];
      if (c >= '0' && c <= '9') digitCodes[i] = sevSegShapes[c - '0'];
      else if (c >= 'A' && c <= 'Z') digitCodes[i] = sevSegShapes[c - 'A' + 10];
      else if (c >= 'a' && c <= 'z') digitCodes[i] = sevSegShapes[c - 'a' + 10];
      else if (c == ' ') digitCodes[i] = 0;
      else if (c == '.') digitCodes[i] = sevSegShapes[38];
      else if (c == '*') digitCodes[i] = sevSegShapes[39];
      else if (c == '_') digitCodes[i] = sevSegShapes[40];
      else digitCodes[i] = sevSegShapes[37];
      if (c != '.' && str[at] == '.') { // a point shares the digit of the character before it
        digitCodes[i] |= sevSegShapes[38];
        at++;
      }
    }
  }
  void blank() {
    for (uint8_t i = 0; i < numDigits; i++) digitCodes[i] = 0;
    goDark(0);
  }
  uint8_t getNumDigits() { return numDigits; }

private:
  uint8_t digitOnVal, digitOffVal, segmentOnVal, segmentOffVal;
  bool resOnSegments, updateWithDelays, leadingZeros;
  uint8_t digitPins[MAXNUMDIGITS];
  uint8_t segmentPins[8];
  uint8_t numDigits;
  uint8_t numSegments;
  uint8_t prevUpdateIdx;
  uint8_t digitCodes[MAXNUMDIGITS];
  uint32_t prevUpdateTime;
  uint16_t ledOnTime;
  uint16_t waitOffTime;
  bool waitOffActive;

  // With resistors on the segments a step is a digit, otherwise it is a segment.
  void lightUp(uint8_t n) {
    if (resOnSegments) {
      digitalWrite(digitPins[n], digitOnVal);
      for (uint8_t s = 0; s < numSegments; s++) if (digitCodes[n] & (1 << s)) digitalWrite(segmentPins[s], segmentOnVal);
    } else {
      digitalWrite(segmentPins[n], segmentOnVal);
      for (uint8_t d = 0; d < numDigits; d++) if (digitCodes[d] & (1 << n)) digitalWrite(digitPins[d], digitOnVal);
    }
  }
  void goDark(uint8_t n) {
    if (resOnSegments) {
      for (uint8_t s = 0; s < numSegments; s++) digitalWrite(segmentPins[s], segmentOffVal);
      digitalWrite(digitPins[n], digitOffVal);
    } else {
      for (uint8_t d = 0; d < numDigits; d++) digitalWrite(digitPins[d], digitOffVal);
      digitalWrite(segmentPins[n], segmentOffVal);
    }
  }
};
`;

/** What every Adafruit_GFX display can do. */
const DRAW = [
  'print', 'println', 'write', 'setCursor', 'setTextSize', 'setTextColor', 'setTextWrap', 'setFont', 'cp437', 'getCursorX', 'getCursorY', 'getTextBounds', 'drawChar',
  'drawPixel', 'drawLine', 'drawFastHLine', 'drawFastVLine', 'drawRect', 'fillRect', 'drawRoundRect', 'fillRoundRect', 'drawCircle', 'fillCircle', 'drawEllipse', 'fillEllipse',
  'drawTriangle', 'fillTriangle', 'drawRotatedRect', 'fillRotatedRect', 'drawBitmap', 'drawXBitmap', 'fillScreen', 'setRotation', 'getRotation', 'width', 'height',
];

/** NEO_GRB and its 29 brothers: in which byte of an LED's data each colour is, two bits for each of W, R, G and B. */
const orders = () => {
  const list = [];
  const add = (done, left) => {
    if (left) return [...left].forEach((c) => add(done + c, left.replace(c, '')));
    const at = (c) => done.indexOf(c);
    list.push(`#define NEO_${done} ${((done.length < 4 ? at('R') : at('W')) << 6) | (at('R') << 4) | (at('G') << 2) | at('B')}`);
  };
  add('', 'RGB');
  add('', 'WRGB');
  return list.join('\n');
};
const row = (f) => Array.from({ length: 256 }, (_, x) => Math.floor(f(x) + 0.5)).join(', ');

const NEOPIXEL = `
typedef uint16_t neoPixelType;
${orders()}
#define NEO_KHZ800 0x0000
#define NEO_KHZ400 0x0100

const uint8_t _simSine[256] PROGMEM = {${row((x) => (Math.sin((x / 128) * Math.PI) + 1) * 127.5)}};
const uint8_t _simGamma[256] PROGMEM = {${row((x) => (x / 255) ** 2.6 * 255)}};

class Adafruit_NeoPixel {
public:
  Adafruit_NeoPixel(uint16_t n, int16_t p = 6, neoPixelType type = NEO_GRB + NEO_KHZ800) {
    updateType(type);
    updateLength(n);
    setPin(p);
  }
  Adafruit_NeoPixel() {
    updateType(NEO_GRB + NEO_KHZ800);
  }
  ~Adafruit_NeoPixel() {
    free(pixels);
    if (pin >= 0) pinMode(pin, INPUT);
  }

  bool begin() {
    if (pin >= 0) {
      pinMode(pin, OUTPUT);
      digitalWrite(pin, LOW);
    }
    begun = true;
    return begun;
  }
  void show() {
    if (!pixels) return;
    while (!canShow()) {}
    _simShow(pin, pixels, numBytes);
    endTime = micros();
  }
  bool canShow() {
    uint32_t now = micros();
    if (endTime > now) endTime = now;
    return now - endTime >= 300;
  }

  void setPin(int16_t p) {
    if (begun && pin >= 0) pinMode(pin, INPUT);
    pin = p;
    if (begun) begin();
  }
  void updateLength(uint16_t n) {
    free(pixels);
    numBytes = n * (wOffset == rOffset ? 3 : 4);
    pixels = (uint8_t *)malloc(numBytes);
    if (!pixels) n = numBytes = 0;
    clear();
    numLEDs = n;
  }
  void updateType(neoPixelType t) {
    bool three = wOffset == rOffset;
    wOffset = (t >> 6) & 3;
    rOffset = (t >> 4) & 3;
    gOffset = (t >> 2) & 3;
    bOffset = t & 3;
    is800KHz = t < 256;
    if (pixels && three != (wOffset == rOffset)) updateLength(numLEDs);
  }

  void setPixelColor(uint16_t n, uint8_t r, uint8_t g, uint8_t b) {
    _simPut(n, r, g, b, 0);
  }
  void setPixelColor(uint16_t n, uint8_t r, uint8_t g, uint8_t b, uint8_t w) {
    _simPut(n, r, g, b, w);
  }
  void setPixelColor(uint16_t n, uint32_t c) {
    _simPut(n, c >> 16, c >> 8, c, c >> 24);
  }
  void fill(uint32_t c = 0, uint16_t first = 0, uint16_t count = 0) {
    uint16_t end = count == 0 || count > numLEDs - first ? numLEDs : first + count;
    for (uint16_t i = first; i < end; i++) setPixelColor(i, c);
  }
  void clear() {
    memset(pixels, 0, numBytes);
  }
  // The colours are kept with the brightness already in them, so going down and up again loses some of them.
  void setBrightness(uint8_t b) {
    uint8_t stored = b + 1;
    if (stored == brightness) return;
    uint8_t before = brightness - 1;
    uint16_t scale = before == 0 ? 0 : b == 255 ? 65535U / before : (((uint16_t)stored << 8) - 1) / before;
    for (uint16_t i = 0; i < numBytes; i++) pixels[i] = (pixels[i] * scale) >> 8;
    brightness = stored;
  }
  void rainbow(uint16_t first_hue = 0, int8_t reps = 1, uint8_t saturation = 255, uint8_t bright = 255, bool gammify = true) {
    for (uint16_t i = 0; i < numLEDs; i++) {
      uint32_t c = ColorHSV(first_hue + (int32_t)i * reps * 65536 / numLEDs, saturation, bright);
      setPixelColor(i, gammify ? gamma32(c) : c);
    }
  }

  uint8_t *getPixels() const { return pixels; }
  uint8_t getBrightness() const { return brightness - 1; }
  int16_t getPin() const { return pin; }
  uint16_t numPixels() const { return numLEDs; }
  uint32_t getPixelColor(uint16_t n) const {
    if (n >= numLEDs) return 0;
    bool three = wOffset == rOffset;
    const uint8_t *p = &pixels[n * (three ? 3 : 4)];
    return Color(_simFull(p[rOffset]), _simFull(p[gOffset]), _simFull(p[bOffset]), three ? 0 : _simFull(p[wOffset]));
  }

  static uint32_t Color(uint8_t r, uint8_t g, uint8_t b) {
    return ((uint32_t)r << 16) | ((uint32_t)g << 8) | b;
  }
  static uint32_t Color(uint8_t r, uint8_t g, uint8_t b, uint8_t w) {
    return ((uint32_t)w << 24) | Color(r, g, b);
  }
  // The hue goes round once in 65536 steps: red, yellow, green, cyan, blue, magenta and red again.
  static uint32_t ColorHSV(uint16_t hue, uint8_t sat = 255, uint8_t val = 255) {
    uint16_t h = ((uint32_t)hue * 1530 + 32768) >> 16;
    uint8_t up = h % 255;
    uint8_t down = 255 - up;
    uint8_t r = 0, g = 0, b = 0;
    switch (h / 255) {
      case 0: r = 255; g = up; break;
      case 1: r = down; g = 255; break;
      case 2: g = 255; b = up; break;
      case 3: g = down; b = 255; break;
      case 4: r = up; b = 255; break;
      case 5: r = 255; b = down; break;
      default: r = 255;
    }
    return Color(_simTone(r, sat, val), _simTone(g, sat, val), _simTone(b, sat, val));
  }
  static uint8_t sine8(uint8_t x) { return pgm_read_byte(&_simSine[x]); }
  static uint8_t gamma8(uint8_t x) { return pgm_read_byte(&_simGamma[x]); }
  static uint32_t gamma32(uint32_t c) {
    return Color(gamma8(c >> 16), gamma8(c >> 8), gamma8(c), gamma8(c >> 24));
  }
  static neoPixelType str2order(const char *v) {
    int8_t r = 0, g = 0, b = 0, w = -1;
    for (int8_t i = 0; v && v[i]; i++) {
      switch (tolower(v[i])) {
        case 'r': r = i; break;
        case 'g': g = i; break;
        case 'b': b = i; break;
        case 'w': w = i; break;
      }
    }
    if (w < 0) w = r;
    return (w << 6) | (r << 4) | ((g & 3) << 2) | (b & 3);
  }

protected:
  bool is800KHz = true;
  bool begun = false;
  uint16_t numLEDs = 0;
  uint16_t numBytes = 0;
  int16_t pin = -1;
  uint8_t brightness = 0; // one more than setBrightness() said; 0 is full brightness
  uint8_t *pixels = NULL;
  uint8_t rOffset = 1, gOffset = 0, bOffset = 2, wOffset = 1;
  uint32_t endTime = 0;
#ifdef __AVR__
  uint8_t _simPort[3];
#endif

private:
  void _simPut(uint16_t n, uint8_t r, uint8_t g, uint8_t b, uint8_t w) {
    if (n >= numLEDs) return;
    if (brightness) {
      r = (r * brightness) >> 8;
      g = (g * brightness) >> 8;
      b = (b * brightness) >> 8;
      w = (w * brightness) >> 8;
    }
    bool three = wOffset == rOffset;
    uint8_t *p = &pixels[n * (three ? 3 : 4)];
    if (!three) p[wOffset] = w;
    p[rOffset] = r;
    p[gOffset] = g;
    p[bOffset] = b;
  }
  uint8_t _simFull(uint8_t v) const {
    return brightness ? ((uint16_t)v << 8) / brightness : v;
  }
  static uint8_t _simTone(uint8_t v, uint8_t sat, uint8_t val) {
    uint8_t pale = ((v * (1 + sat)) >> 8) + 255 - sat;
    return ((uint16_t)pale * (1 + val)) >> 8;
  }
};
`;

export const LIB_TEXT = {
  'Adafruit_NeoPixel.h': {
    src: NEOPIXEL,
    names: ['Adafruit_NeoPixel', 'NEO_GRB', 'NEO_RGB', 'NEO_GRBW', 'NEO_RGBW', 'NEO_KHZ800', 'NEO_KHZ400', 'neoPixelType'],
    classes: {
      Adafruit_NeoPixel: ['begin', 'show', 'setPixelColor', 'clear', 'fill', 'setBrightness', 'Color', 'ColorHSV', 'gamma32', 'rainbow', 'numPixels', 'getPixelColor', 'getBrightness', 'getPixels', 'sine8', 'gamma8',
        'updateLength', 'updateType', 'setPin', 'getPin', 'canShow'],
    },
  },
  'Keypad.h': {
    src: KEYPAD,
    names: ['Keypad', 'makeKeymap', 'NO_KEY', 'KeypadEvent', 'KeyState', 'PRESSED', 'HOLD', 'RELEASED'],
    classes: { Keypad: ['getKey', 'waitForKey', 'getKeys', 'getState', 'isPressed', 'keyStateChanged', 'addEventListener', 'setDebounceTime', 'setHoldTime', 'findInList', 'numKeys', 'begin', 'key'] },
  },
  'SevSeg.h': {
    src: SEVSEG,
    names: ['SevSeg', 'COMMON_CATHODE', 'COMMON_ANODE', 'N_TRANSISTORS', 'P_TRANSISTORS'],
    classes: { SevSeg: ['begin', 'refreshDisplay', 'setNumber', 'setNumberF', 'setChars', 'setSegments', 'setSegmentsDigit', 'getSegments', 'setBrightness', 'blank', 'getNumDigits'] },
  },
  'Adafruit_GFX.h': {
    src: GFX,
    names: ['Adafruit_GFX', 'GFXcanvas1', 'GFXfont', 'GFXglyph'],
    classes: { GFXcanvas1: [...DRAW, 'getBuffer', 'getPixel'] },
  },
  'Adafruit_SSD1306.h': {
    src: `#include <Wire.h>\n#include <Adafruit_GFX.h>\n${SSD1306}`,
    names: ['Adafruit_SSD1306', 'SSD1306_WHITE', 'SSD1306_BLACK', 'SSD1306_INVERSE', 'SSD1306_SWITCHCAPVCC', 'WHITE', 'BLACK', 'INVERSE'],
    classes: {
      Adafruit_SSD1306: ['begin', 'display', 'clearDisplay', ...DRAW, 'invertDisplay', 'dim', 'startscrollright', 'startscrollleft', 'startscrolldiagright', 'startscrolldiagleft',
        'stopscroll', 'getPixel', 'getBuffer', 'ssd1306_command'],
    },
  },
  'IRremote.hpp': {
    src: IRREMOTE,
    names: ['IrReceiver', 'ENABLE_LED_FEEDBACK', 'DISABLE_LED_FEEDBACK', 'IRData', 'IRDATA_FLAGS_IS_REPEAT', 'IRDATA_FLAGS_WAS_OVERFLOW', 'IRDATA_FLAGS_EMPTY', 'IRRawDataType', 'decode_type_t', 'printActiveIRProtocols',
      'getProtocolString', 'setLEDFeedback', 'bitreverse32Bit'],
    classes: {
      IRrecv: ['begin', 'decode', 'decodedIRData', 'resume', 'printIRResultShort', 'printIRSendUsage', 'printIRResultRawFormatted', 'printIRResultMinimal', 'getProtocolString', 'available', 'read', 'start', 'stop', 'isIdle',
        'registerReceiveCompleteCallback', 'enableIRIn', 'disableIRIn', 'blink13'],
      IRData: ['command', 'address', 'protocol', 'flags', 'decodedRawData', 'numberOfBits', 'extra'],
    },
    objects: { IrReceiver: 'IRrecv' },
  },
  'IRremote.h': {
    src: `#include <IRremote.hpp>\n${IRREMOTE_OLD}`,
    names: ['IRrecv', 'decode_results', 'REPEAT'],
    classes: { decode_results: ['value', 'decode_type', 'address', 'bits', 'isRepeat', 'overflow', 'rawbuf', 'rawlen'] },
  },
};
/** Everything that a sketch gets with this #include. */
export const textNames = (header) => {
  const lib = Object.hasOwn(LIB_TEXT, header) && LIB_TEXT[header];
  return lib ? [...lib.names, ...[...lib.src.matchAll(/^#include <(.+)>/gm)].flatMap((m) => textNames(m[1]))] : [];
};
export const textClass = (name) => {
  for (const lib of Object.values(LIB_TEXT)) if (Object.hasOwn(lib.classes, name)) return lib.classes[name];
  return null;
};
