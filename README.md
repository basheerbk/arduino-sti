# Arduino Uno Simulator

A Tinkercad-style Arduino Uno simulator that runs entirely in the browser. Build a circuit by
dragging parts and drawing jumper wires, write a sketch, press **Start Simulation**. There is no
compiler and no server: the sketch is interpreted in the browser, so the site is fully static and
deploys to Vercel (or any static host) as-is. Parts are drawn with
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

The simulator understands the Arduino language for the parts in this kit only, and reports
anything else as an error while you type.

- **Libraries:** `Servo.h`, `LiquidCrystal_I2C.h`, `DHT.h`, `Stepper.h`, `NewPing.h`, `Wire.h`
- **Built in:** pinMode, digitalWrite/Read, analogRead/Write (PWM), delay, delayMicroseconds, millis,
  micros, tone/noTone, pulseIn, shiftOut, attachInterrupt (pins 2, 3), map, constrain, random, math,
  Serial (print, println, read, available, parseInt, readString…), String, arrays, sprintf, dtostrf
- **Not available:** other libraries, pointers (except `char*` text), structs and classes
- Types behave like on a real Uno: `int` is 16-bit, `long` 32-bit, `float`/`double` 32-bit;
  overflow wraps the same way. Timing runs at a simulated 16 MHz, and Serial is paced at the baud rate.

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
| Arduino Uno | headers | — |
| 9V Battery | +, – | powers circuits on its own |
| Push Button (extra) | 4 legs | for the breadboard |

## Using the app

- Drag parts from the left palette (or click to add at the center); the search box filters parts.
- Click a pin to start a wire, click another pin to finish. Esc / right-click cancels.
  Hovering a pin highlights everything connected to it.
- Select a part: **R** rotates, **Delete** removes. **Ctrl+Z / Ctrl+Y** undo / redo.
- Mouse wheel zooms, drag empty space to pan, the fit button frames the circuit.
- The code editor checks the sketch as you type; click the problems badge to jump to an error.
  Ctrl+Space shows suggestions.
- Projects auto-save in the browser. **Save** downloads a `.json` file, **Open** loads `.json` (or an
  `.ino` into the code editor), **Share** makes a link that contains the whole project.

## How it works

- `src/arduino/compiler.js` — translates the sketch (a C++ subset) into JavaScript generator
  functions with AVR integer semantics, and produces the errors shown in the editor
- `src/arduino/runtime.js` — the virtual Uno: 16 MHz cycle clock, event queue, pins, PWM, tone,
  interrupts, Serial, Wire; `src/arduino/libraries.js` — Servo, LiquidCrystal_I2C, DHT, Stepper, NewPing
- `src/circuit/netlist.js` — wires + breadboard strips + plugged-in pins → electrical nets
- `src/circuit/solver.js` — DC nodal solver (resistors, LEDs, sources, powered modules)
- `src/sim/engine.js` — runs the virtual Uno each frame and re-solves the circuit whenever a pin
  changes; feeds voltages back to inputs; PWM brightness, buzzer frequency, warnings
- `src/sim/devices.js` — timing-exact devices: servo, HC-SR04, LCD (PCF8574 + HD44780 over I2C), stepper
- `src/parts/catalog.js` — every part's look, settings and electrical model; `src/parts/custom.js` — custom SVG parts
- `src/editor/editor.js` — the canvas editor; `src/projects.js` — example projects
- `src/ui/` — code editor (CodeMirror), dialogs and toasts, icons; `src/main.js` — app wiring
