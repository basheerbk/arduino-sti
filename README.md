# Arduino Uno and ESP32 Simulator

A circuit simulator for the Arduino Uno and the ESP32 that runs entirely in the browser. Build a
circuit by dragging parts and drawing jumper wires, write a sketch, press **Start Simulation**.
There is no compile server: the sketch is translated to JavaScript in the browser, so the simulator
is fully static and runs from any static host. Parts are drawn with
[wokwi-elements](https://github.com/wokwi/wokwi-elements) plus custom SVG parts.

## Run locally

```powershell
npm install
npm run dev
```

Open http://localhost:5173, pick something from **Examples**, press **Start Simulation** (or Ctrl+Enter).

## Deploy to Vercel

Push the folder to a Git repository and import it in Vercel. It detects Vite automatically:
build command `npm run build`, output directory `dist`. No environment variables or server functions are needed.
To check the production build locally: `npm run build` then `npx vite preview`.

## What sketches can use

The simulator understands Arduino C++ and reports mistakes while you type, in the words of the real
compiler where it can. Which functions and libraries there are depends on the board in the project.

- **Language:** structs, classes (inheritance, virtual functions, operators), pointers and references,
  `new`/`delete`, templates, lambdas, function pointers, enums, multi-dimensional arrays, `PROGMEM`,
  the preprocessor (`#define` with arguments, `#if`…), and extra code tabs (`.h`, `.cpp`, `.ino`)
- **Libraries, both boards:** `LiquidCrystal_I2C.h`, `DHT.h`, `Stepper.h`, `NewPing.h`, `Keypad.h`, `SevSeg.h`,
  `Adafruit_SSD1306.h` with `Adafruit_GFX.h`, `Adafruit_NeoPixel.h`, `IRremote.hpp` (receiving), `Wire.h`,
  `EEPROM.h`, and for servos `Servo.h` (Uno) or `ESP32Servo.h`
- **ESP32 also:** `Preferences.h`, `Ticker.h`, FreeRTOS (tasks, queues, semaphores, event groups, timers),
  `Serial.printf`, `ledc…` PWM, `dacWrite`, `touchRead`, hardware timers, deep sleep, `ESP.restart()`
- **Not available yet:** Wi-Fi and Bluetooth, SPI, `SoftwareSerial`, timer interrupts with `ISR()`, `goto`,
  the C++ standard library (`std::string`, `std::vector`…), and every other library
- Types behave like on the real board: `int` is 16-bit on the Uno and 32-bit on the ESP32, `double` is
  only a `float` on the Uno, and overflow wraps the same way. Timing runs at a simulated 16 MHz, and
  Serial is paced at the baud rate.
- **Memory:** a sketch whose variables don't fit into the board (2,048 bytes on the Uno) is refused.
  The Uno's numbers are usually within about 30 bytes of the real compiler's; the ESP32's are an estimate.

## Components

| Part | Pins | How to interact |
|---|---|---|
| LED | A (anode +), C (cathode –) | color setting; needs a resistor or you get a burn-out warning |
| Button Module | S, +, – | hold the red cap; output HIGH (or LOW) when pressed |
| Potentiometer | GND, SIG, VCC | drag the knob — real voltage divider |
| Buzzer | 1, 2 | `tone()`; toolbar speaker button to hear it |
| Servo | GND, V+, PWM | `Servo` library, pulse width → angle |
| IR Sensor (obstacle) | VCC, GND, OUT | click it to place an obstacle; OUT goes LOW |
| Ultrasonic HC-SR04 | VCC, TRIG, ECHO, GND | Distance slider; `pulseIn()` and `NewPing` work |
| Soil Moisture | VCC, GND, DO, AO | Moisture slider; AO ~1023 dry, DO LOW when wet |
| LCD I2C 16×2 | GND, VCC, SDA→A4, SCL→A5 | `LiquidCrystal_I2C`, address 0x27 or 0x3F |
| DHT11 | S (data), +, – | Temperature / Humidity sliders; `DHT` library |
| LDR Module | VCC, GND, DO, AO | Light slider; AO drops with light, DO LOW when bright |
| Water Level | S, +, – | Level slider; S 0…~700 |
| Stepper + Driver | IN1–IN4, +, – | 28BYJ-48 + ULN2003, `Stepper(2048, 8, 10, 9, 11)` |
| Sound Sensor | AOUT, GND, VCC, DOUT | Noise slider + **Clap** button; DOUT HIGH when loud |
| Breadboard | a–j × 30, ± rails | parts dropped on it plug into the holes (pins turn green) |
| Jumper Wire | — | click a pin, then another pin; click empty space for bends |
| Resistor | 1, 2 | 100Ω … 100kΩ |
| Arduino Uno | headers | 5 V board |
| ESP32 | 30 pins | 3.3 V board (DevKit V1); a project has one board |
| 9V Battery | +, – | powers circuits on its own |
| Push Button (extra) | 4 legs | for the breadboard |
| RGB LED | R, COM, G, B | common cathode or anode; a resistor for each colour |
| NeoPixel Strip / Ring | GND, VCC, DIN, DOUT | `Adafruit_NeoPixel`; 4–30 LEDs; more of them in a row through DOUT |
| 7-Segment Display / 4-Digit Display | A–G, DP, COM or DIG1–DIG4 | `SevSeg` or your own code; common cathode or anode |
| OLED Display 128×64 | GND, VCC, SCL→A5, SDA→A4 | `Adafruit_SSD1306`, address 0x3C or 0x3D |
| Keypad 4×4 | R1–R4, C1–C4 | `Keypad`; click its keys, then your own keyboard works too |
| Joystick | GND, VCC, VRx, VRy, SW | drag the stick, click to press it |
| Motion Sensor (PIR) | VCC, OUT, GND | click it to move in front of it; OUT HIGH for 3, 5 or 10 s |
| IR Remote | none | press its keys; an IR Receiver sees its light |
| IR Receiver | GND, VCC, DAT | `IRremote`; gets the NEC codes of the remote |
| Relay Module | VCC, GND, IN, NO, COM, NC | switches a second circuit, for example with the 9V battery |

## Using the app

- Drag parts from the left palette (or click to add at the center); the search box filters parts.
- Click a pin to start a wire, click another pin to finish. Esc / right-click cancels.
  Hovering a pin highlights everything connected to it.
- Select a part: **R** rotates, **Delete** removes. **Ctrl+Z / Ctrl+Y** undo / redo.
- Mouse wheel zooms, drag empty space to pan, the fit button frames the circuit.
- The code editor checks the sketch as you type; click the problems badge to jump to an error.
  Ctrl+Space shows suggestions.
- **+** above the code adds a tab, such as `pitches.h`. The **⋯** on the open tab renames or deletes it.
- Projects auto-save in the browser. **Save** downloads a `.json` file, **Open** loads `.json`, an `.ino`
  into the code editor, or a `.h`/`.cpp` file as a tab. **Share** makes a link that contains the whole project.

## How it works

- `src/arduino/cpp/` — translates the sketch into JavaScript generator functions that behave like the
  real board's numbers, and makes the errors shown in the editor. In order: `preprocess.js` and `lexer.js`
  (text → tokens), `parser.js` (tokens → tree), `gen.js`, `exprs.js` and `builtins.js` (tree → JavaScript);
  `libmeta.js` lists the libraries, constants and boards' own names, `memory.js` is what pointers and
  objects need while the sketch runs, and `compile.js` is the way in
- `src/arduino/cpp/libtext.js` — the libraries that are C++ themselves: Keypad, SevSeg, Adafruit_NeoPixel, and
  from `libs/` the real code of Adafruit_GFX, Adafruit_SSD1306 and IRremote (trimmed; licences at the top)
- `src/arduino/runtime.js` — the virtual board: 16 MHz cycle clock, event queue, pins, PWM, tone,
  interrupts, Serial, Wire, sleep; `src/arduino/rtos.js` — FreeRTOS for the ESP32; `src/arduino/ir.js` — the
  timer with which IRremote listens to its pin;
  `src/arduino/libraries.js` — Servo, LiquidCrystal_I2C, DHT, Stepper, NewPing, EEPROM, Preferences, Ticker
- `src/boards.js` — pins, voltages and names of both boards
- `src/circuit/netlist.js` — wires + breadboard strips + plugged-in pins → electrical nets
- `src/circuit/solver.js` — DC nodal solver (resistors, LEDs, sources, powered modules)
- `src/sim/engine.js` — runs the virtual board each frame and re-solves the circuit whenever a pin
  changes; feeds voltages back to inputs; PWM brightness, buzzer frequency, warnings
- `src/sim/devices.js` — timing-exact devices: servo, HC-SR04, LCD (PCF8574 + HD44780 over I2C), stepper,
  OLED (SSD1306 over I2C), NeoPixels, 7-segment displays, relay, IR remote and receiver
- `src/parts/catalog.js` — every part's look, settings and electrical model; `src/parts/custom.js` — custom SVG parts
- `src/editor/editor.js` — the canvas editor; `src/projects.js` — example projects
- `src/ui/` — code editor (CodeMirror) and its tabs, dialogs and toasts, icons; `src/main.js` — app wiring
- `scripts/licenses.mjs` — collects the licences of everything the site ships into `licenses.txt` at each build

## Tests

```powershell
npm test
```

Checks the translator and the virtual board in a few seconds, without a browser: the sketches of all lessons
and examples, the language, error messages, memory, sketches that could hang the page, and that a shared
sketch can't bring JavaScript of its own. It also runs the payment tests.
