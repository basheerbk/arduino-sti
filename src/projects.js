// Ready-made example projects: circuit + sketch, one for each kit component.
import { CATALOG, createPartElement } from './parts/catalog.js';
import { PITCH as P, breadboardHole } from './parts/custom.js';

const UX = 300; // Arduino position used by every example
const UY = 300;

const RED = '#e53935', BLACK = '#212121', BLUE = '#1e88e5', GREEN = '#43a047', YELLOW = '#fdd835', ORANGE = '#fb8c00', PURPLE = '#8e24aa';

const pinCache = new Map();
function pinOffset(type, pin) {
  if (!pinCache.has(type)) pinCache.set(type, createPartElement(type, { ...CATALOG[type].defaults }).pinInfo);
  const p = pinCache.get(type).find((x) => x.name === pin);
  if (!p) throw new Error(`${type} has no pin ${pin}`);
  return p;
}

// Route helpers: functions of (from, to) returning bend points
const mid = (A, B) => [[A.x, (A.y + B.y) / 2], [B.x, (A.y + B.y) / 2]];
const vhv = (y) => (A, B) => [[A.x, y], [B.x, y]];
const around = (x, y1, y2) => (A, B) => [[A.x, y1], [x, y1], [x, y2], [B.x, y2]];
const sideDown = (x, y) => (A, B) => [[x, A.y], [x, y], [B.x, y]];

class Builder {
  constructor(board = 'uno') {
    this.parts = [{ id: board, type: board, x: UX, y: UY, rot: 0, props: {} }];
    this.wires = [];
    this.n = 0;
  }
  part(type, x, y, props = {}) {
    const id = `${type}${++this.n}`;
    this.parts.push({ id, type, x, y, rot: 0, props });
    return id;
  }
  /** Place a part so that `pin` sits in breadboard hole `hole`. */
  onBoard(type, pin, bbId, hole, props = {}) {
    const bb = this.parts.find((p) => p.id === bbId);
    const h = breadboardHole(hole);
    const off = pinOffset(type, pin);
    return this.part(type, bb.x + h.x - off.x, bb.y + h.y - off.y, props);
  }
  pos(ref) {
    const [id, pin] = ref.split(':');
    const part = this.parts.find((p) => p.id === id);
    if (part.type === 'breadboard') {
      const h = breadboardHole(pin);
      return { x: part.x + h.x, y: part.y + h.y };
    }
    const o = pinOffset(part.type, pin);
    return { x: part.x + o.x, y: part.y + o.y };
  }
  wire(a, b, color, route) {
    const [pa, pinA] = a.split(':');
    const [pb, pinB] = b.split(':');
    const points = route ? route(this.pos(a), this.pos(b)) : [];
    this.wires.push({ id: `w${this.wires.length + 1}`, from: { part: pa, pin: pinA }, to: { part: pb, pin: pinB }, color, points });
  }
  done(code) {
    return { code, parts: this.parts, wires: this.wires };
  }
}

/** Breadboard placed above the Uno; holes land on the 0.1" grid. */
function breadboard(b) {
  return b.part('breadboard', 29.5 * P, 8 * P);
}

/** Module with pins on its bottom edge above the Uno: VCC from 5V around the left side. */
function powerFromBelow(b, vccRef, x = UX - 20) {
  const A = b.pos(vccRef);
  b.wire('uno:5V', vccRef, RED, around(x, UY + 222, A.y + 22));
}

export const PROJECTS = {
  'Blink LED (breadboard)': () => {
    const b = new Builder();
    const bb = breadboard(b);
    b.onBoard('led', 'A', bb, 'f14', { color: 'red' });
    b.onBoard('resistor', '1', bb, 'g7', { value: '220' });
    b.wire(`${bb}:j7`, `${bb}:bn7`, BLACK);
    b.wire('uno:13', `${bb}:j14`, ORANGE, mid);
    b.wire('uno:GND.1', `${bb}:bn3`, BLACK, vhv(UY - 26));
    return b.done(`// Blinks an LED on the breadboard (D13 → LED → 220Ω → GND)
const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);
  delay(500);
  digitalWrite(LED, LOW);
  delay(500);
}
`);
  },

  'ESP32: Blink an LED': () => {
    const b = new Builder('esp32');
    const bb = breadboard(b);
    b.onBoard('led', 'A', bb, 'f14', { color: 'red' });
    b.onBoard('resistor', '1', bb, 'g7', { value: '220' });
    b.wire(`${bb}:j7`, `${bb}:bn7`, BLACK);
    b.wire('esp32:D4', `${bb}:j14`, ORANGE, (A, B) => [[B.x, A.y]]);
    b.wire('esp32:GND.1', `${bb}:bn3`, BLACK, (A, B) => [[A.x + 30, A.y], [A.x + 30, UY - 26], [B.x, UY - 26]]);
    return b.done(`// ESP32: blinks the LED on GPIO4 and the built-in LED on GPIO2
const int LED = 4;

void setup() {
  pinMode(LED, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  digitalWrite(LED, HIGH);
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println("on");
  delay(500);
  digitalWrite(LED, LOW);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("off");
  delay(500);
}
`);
  },

  'Button Module': () => {
    const b = new Builder();
    const m = b.part('buttonModule', 330, 150);
    b.wire(`${m}:OUT`, 'uno:2', GREEN, vhv(258));
    b.wire(`${m}:GND`, 'uno:GND.1', BLACK, vhv(268));
    powerFromBelow(b, `${m}:VCC`);
    return b.done(`// Press the button module: the onboard LED (L) lights up
const int BUTTON = 2;

void setup() {
  pinMode(BUTTON, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int pressed = digitalRead(BUTTON);   // module outputs HIGH when pressed
  digitalWrite(LED_BUILTIN, pressed);

  static int last = LOW;
  if (pressed != last) {
    Serial.println(pressed ? "Pressed" : "Released");
    last = pressed;
  }
}
`);
  },

  Potentiometer: () => {
    const b = new Builder();
    const pot = b.part('pot', 470, 530);
    b.wire(`${pot}:GND`, 'uno:GND.2', BLACK, mid);
    b.wire(`${pot}:VCC`, 'uno:5V', RED, sideDown(530, 520));
    b.wire(`${pot}:SIG`, 'uno:A0', GREEN, sideDown(509, 512));
    return b.done(`// Turn the knob and watch the value in the serial monitor
void setup() {
  Serial.begin(9600);
}

void loop() {
  int value = analogRead(A0);             // 0 .. 1023
  float volts = value * 5.0 / 1023.0;
  Serial.print("A0 = ");
  Serial.print(value);
  Serial.print("   ");
  Serial.print(volts, 2);
  Serial.println(" V");
  delay(250);
}
`);
  },

  Buzzer: () => {
    const b = new Builder();
    const bz = b.part('buzzer', 440, 175);
    b.wire(`${bz}:1`, 'uno:GND.1', BLACK, mid);
    b.wire(`${bz}:2`, 'uno:8', ORANGE, mid);
    return b.done(`// Plays a scale on the buzzer. Click "Sound" in the toolbar to hear it.
const int BUZZER = 8;
int notes[] = { 262, 294, 330, 349, 392, 440, 494, 523 };

void setup() {}

void loop() {
  for (int i = 0; i < 8; i++) {
    tone(BUZZER, notes[i], 200);
    delay(250);
  }
  noTone(BUZZER);
  delay(1000);
}
`);
  },

  Servo: () => {
    const b = new Builder();
    const s = b.part('servo', 630, 200);
    b.wire(`${s}:PWM`, 'uno:9', ORANGE, (A, B) => [[600, A.y], [600, 285], [B.x, 285]]);
    b.wire(`${s}:V+`, 'uno:5V', RED, (A, B) => [[610, A.y], [610, 540], [B.x, 540]]);
    b.wire(`${s}:GND`, 'uno:GND.1', BLACK, (A, B) => [[595, A.y], [595, 275], [B.x, 275]]);
    return b.done(`// Sweeps the servo from 0° to 180° and back
#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9);
}

void loop() {
  for (int a = 0; a <= 180; a += 2) { servo.write(a); delay(15); }
  for (int a = 180; a >= 0; a -= 2) { servo.write(a); delay(15); }
}
`);
  },

  'IR Sensor': () => {
    const b = new Builder();
    const ir = b.part('irSensor', 500, 150);
    b.wire(`${ir}:OUT`, 'uno:4', GREEN, vhv(268));
    b.wire(`${ir}:GND`, 'uno:GND.1', BLACK, vhv(278));
    powerFromBelow(b, `${ir}:VCC`);
    return b.done(`// Click the IR sensor to put an obstacle in front of it
const int IR = 4;

void setup() {
  pinMode(IR, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  bool obstacle = digitalRead(IR) == LOW;   // LOW = something detected
  digitalWrite(LED_BUILTIN, obstacle);

  static bool last = false;
  if (obstacle != last) {
    Serial.println(obstacle ? "Obstacle detected!" : "Path clear");
    last = obstacle;
  }
  delay(20);
}
`);
  },

  'Ultrasonic Distance': () => {
    const b = new Builder();
    const us = b.part('ultrasonic', 380, 150);
    b.wire(`${us}:TRIG`, 'uno:8', ORANGE, vhv(285));
    b.wire(`${us}:ECHO`, 'uno:7', BLUE, vhv(270));
    b.wire(`${us}:GND`, 'uno:GND.1', BLACK, vhv(258));
    powerFromBelow(b, `${us}:VCC`);
    return b.done(`// HC-SR04: select the sensor and drag the Distance slider
const int TRIG = 8, ECHO = 7;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);

  long duration = pulseIn(ECHO, HIGH);
  float cm = duration * 0.0343 / 2;
  Serial.print("Distance: ");
  Serial.print(cm, 1);
  Serial.println(" cm");
  delay(300);
}
`);
  },

  'Soil Moisture': () => {
    const b = new Builder();
    const s = b.part('soil', 480, 540);
    b.wire(`${s}:VCC`, 'uno:5V', RED, vhv(512));
    b.wire(`${s}:GND`, 'uno:GND.3', BLACK, vhv(518));
    b.wire(`${s}:AO`, 'uno:A0', GREEN, vhv(524));
    b.wire(`${s}:DO`, 'uno:2', YELLOW, (A, B) => [[A.x, 530], [600, 530], [600, 285], [B.x, 285]]);
    return b.done(`// Select the sensor and change Moisture. Lights L when the soil is dry.
const int SOIL = A0, DO_PIN = 2;

void setup() {
  pinMode(DO_PIN, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(SOIL);                       // ~1023 dry, ~260 wet
  int percent = map(raw, 1023, 260, 0, 100);
  bool wet = digitalRead(DO_PIN) == LOW;
  digitalWrite(LED_BUILTIN, !wet);                  // needs water!
  Serial.print("Moisture: ");
  Serial.print(percent);
  Serial.print("%  raw=");
  Serial.print(raw);
  Serial.println(wet ? "  (wet)" : "  (dry - water me!)");
  delay(500);
}
`);
  },

  'LCD I2C': () => {
    const b = new Builder();
    const lcd = b.part('lcd', 330, 60);
    b.wire(`${lcd}:GND`, 'uno:GND.2', BLACK, sideDown(290, 515));
    b.wire(`${lcd}:VCC`, 'uno:5V', RED, sideDown(282, 521));
    b.wire(`${lcd}:SDA`, 'uno:A4', BLUE, sideDown(274, 527));
    b.wire(`${lcd}:SCL`, 'uno:A5', YELLOW, sideDown(266, 533));
    return b.done(`// 16x2 LCD with I2C backpack (address 0x27): SDA → A4, SCL → A5
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Hello, Arduino!");
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print("Uptime: ");
  lcd.print(millis() / 1000);
  lcd.print(" s   ");
  delay(200);
}
`);
  },

  'DHT11 + LCD': () => {
    const b = new Builder();
    const lcd = b.part('lcd', 250, 40);
    const dht = b.part('dht11', 600, 160);
    b.wire(`${lcd}:GND`, 'uno:GND.2', BLACK, sideDown(230, 515));
    b.wire(`${lcd}:VCC`, 'uno:5V', RED, sideDown(222, 521));
    b.wire(`${lcd}:SDA`, 'uno:A4', BLUE, sideDown(214, 527));
    b.wire(`${lcd}:SCL`, 'uno:A5', YELLOW, sideDown(206, 533));
    b.wire(`${dht}:DATA`, 'uno:2', GREEN, vhv(270));
    b.wire(`${dht}:GND`, 'uno:GND.1', BLACK, vhv(285));
    b.wire(`${dht}:VCC`, 'uno:3.3V', RED, (A, B) => [[A.x, 262], [650, 262], [650, 545], [B.x, 545]]);
    return b.done(`// DHT11 temperature & humidity on the LCD. Select the DHT11 to change the values.
#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

DHT dht(2, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  Serial.begin(9600);
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (isnan(t) || isnan(h)) {
    lcd.setCursor(0, 0);
    lcd.print("Sensor error    ");
    Serial.println("Failed to read DHT11");
  } else {
    lcd.setCursor(0, 0);
    lcd.print("Temp: ");
    lcd.print(t, 0);
    lcd.print((char)223);
    lcd.print("C     ");
    lcd.setCursor(0, 1);
    lcd.print("Humidity: ");
    lcd.print(h, 0);
    lcd.print("%   ");
    Serial.print("T=");
    Serial.print(t);
    Serial.print("C  H=");
    Serial.print(h);
    Serial.println("%");
  }
  delay(2000);
}
`);
  },

  'LDR Night Light': () => {
    const b = new Builder();
    const ldr = b.part('ldr', 330, 545);
    b.wire(`${ldr}:VCC`, 'uno:5V', RED, sideDown(512, 512));
    b.wire(`${ldr}:GND`, 'uno:GND.3', BLACK, sideDown(520, 518));
    b.wire(`${ldr}:AO`, 'uno:A0', GREEN, sideDown(536, 524));
    b.wire(`${ldr}:DO`, 'uno:3', YELLOW, (A, B) => [[600, A.y], [600, 285], [B.x, 285]]);
    return b.done(`// Select the LDR and drag Light. The L LED turns on when it gets dark.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(A0);          // high = dark, low = bright
  bool dark = light > 500;
  digitalWrite(LED_BUILTIN, dark);
  Serial.print("LDR = ");
  Serial.print(light);
  Serial.println(dark ? "  dark -> light ON" : "  bright");
  delay(300);
}
`);
  },

  'Water Level': () => {
    const b = new Builder();
    const w = b.part('water', 500, 540);
    b.wire(`${w}:S`, 'uno:A1', GREEN, vhv(512));
    b.wire(`${w}:VCC`, 'uno:5V', RED, vhv(518));
    b.wire(`${w}:GND`, 'uno:GND.3', BLACK, vhv(524));
    return b.done(`// Select the sensor and change the water level
void setup() {
  Serial.begin(9600);
}

void loop() {
  int level = analogRead(A1);    // 0 = dry ... ~700 = fully under water
  Serial.print("Water level: ");
  Serial.print(level);
  if (level < 100) Serial.println("  (empty)");
  else if (level < 400) Serial.println("  (low)");
  else Serial.println("  (high)");
  delay(400);
}
`);
  },

  'Stepper Motor': () => {
    const b = new Builder();
    const st = b.part('stepper', 600, 150);
    ['IN1', 'IN2', 'IN3', 'IN4'].forEach((pin, k) => {
      b.wire(`${st}:${pin}`, `uno:${8 + k}`, [BLUE, PURPLE, YELLOW, ORANGE][k], (A, B) => [[590 - k * 6, A.y], [590 - k * 6, 255 + k * 8], [B.x, 255 + k * 8]]);
    });
    b.wire(`${st}:VCC`, 'uno:5V', RED, (A, B) => [[A.x, 533], [B.x, 533]]);
    b.wire(`${st}:GND`, 'uno:GND.3', BLACK, (A, B) => [[A.x, 525], [B.x, 525]]);
    return b.done(`// 28BYJ-48 stepper + ULN2003: one turn clockwise, one turn back
#include <Stepper.h>

const int STEPS = 2048;                  // steps per revolution
Stepper motor(STEPS, 8, 10, 9, 11);      // IN1, IN3, IN2, IN4

void setup() {
  motor.setSpeed(12);                    // RPM
  Serial.begin(9600);
}

void loop() {
  Serial.println("Clockwise");
  motor.step(STEPS / 2);
  delay(500);
  Serial.println("Counter-clockwise");
  motor.step(-STEPS / 2);
  delay(500);
}
`);
  },

  'Sound Sensor (clap)': () => {
    const b = new Builder();
    const s = b.part('sound', 540, 545);
    b.wire(`${s}:VCC`, 'uno:5V', RED, sideDown(520, 512));
    b.wire(`${s}:GND`, 'uno:GND.3', BLACK, sideDown(528, 518));
    b.wire(`${s}:AOUT`, 'uno:A0', GREEN, (A, B) => [[512, A.y], [512, 505], [B.x, 505]]);
    b.wire(`${s}:DOUT`, 'uno:2', YELLOW, (A, B) => [[600, A.y], [600, 285], [B.x, 285]]);
    return b.done(`// Select the sound sensor and press Clap: each clap toggles the L LED
const int SOUND = 2;
bool ledOn = false;

void setup() {
  pinMode(SOUND, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  if (digitalRead(SOUND) == HIGH) {     // loud sound detected
    ledOn = !ledOn;
    digitalWrite(LED_BUILTIN, ledOn);
    Serial.println(ledOn ? "Clap! LED on" : "Clap! LED off");
    delay(300);                         // ignore the echo of the same clap
  }
}
`);
  },

  '9V Battery LED': () => {
    const b = new Builder();
    const bb = breadboard(b);
    const bat = b.part('battery', 110, 196);
    b.onBoard('led', 'A', bb, 'f14', { color: 'green' });
    b.onBoard('resistor', '1', bb, 'g7', { value: '1000' });
    b.wire(`${bb}:j7`, `${bb}:bn7`, BLACK);
    b.wire(`${bb}:j14`, `${bb}:bp14`, RED);
    b.wire(`${bat}:+`, `${bb}:bp2`, RED, (A, B) => [[A.x - 10, A.y], [A.x - 10, B.y + 14], [B.x, B.y + 14]]);
    b.wire(`${bat}:-`, `${bb}:bn2`, BLACK, (A, B) => [[A.x - 5, A.y], [A.x - 5, B.y]]);
    return b.done(`// No code needed: the 9V battery powers the LED through a 1kΩ resistor.
// Press Run to start the simulation.
void setup() {}
void loop() {}
`);
  },

  'RGB LED': () => {
    const b = new Builder();
    const bb = breadboard(b);
    b.onBoard('rgbLed', 'R', bb, 'f20');
    b.onBoard('resistor', '1', bb, 'h14', { value: '220' });
    b.onBoard('resistor', '1', bb, 'g22', { value: '220' });
    b.onBoard('resistor', '1', bb, 'i23', { value: '220' });
    b.wire(`${bb}:j21`, `${bb}:bn21`, BLACK);
    b.wire('uno:GND.1', `${bb}:bn3`, BLACK, vhv(280));
    b.wire('uno:11', `${bb}:j14`, RED, vhv(272));
    b.wire('uno:6', `${bb}:j28`, GREEN, vhv(272));
    b.wire('uno:5', `${bb}:j29`, BLUE, vhv(280));
    return b.done(`// Mixes red, green and blue light into other colours
const int RED = 11;             // PWM pins: they have a ~ on the board
const int GREEN = 6;
const int BLUE = 5;

void setup() {
  pinMode(RED, OUTPUT);
  pinMode(GREEN, OUTPUT);
  pinMode(BLUE, OUTPUT);
}

void show(int red, int green, int blue) {
  analogWrite(RED, red);        // 0 is off, 255 is full light
  analogWrite(GREEN, green);
  analogWrite(BLUE, blue);
  delay(800);
}

void loop() {
  show(255, 0, 0);              // red
  show(0, 255, 0);              // green
  show(0, 0, 255);              // blue
  show(255, 255, 0);            // yellow
  show(0, 255, 255);            // cyan
  show(255, 0, 255);            // pink
  show(255, 255, 255);          // white
}
`);
  },

  'Motion Alarm': () => {
    const b = new Builder();
    const pir = b.part('pir', 330, 140);
    const bz = b.part('buzzer', 500, 160);
    powerFromBelow(b, `${pir}:VCC`);
    b.wire(`${pir}:OUT`, 'uno:7', GREEN, vhv(262));
    b.wire(`${pir}:GND`, 'uno:GND.1', BLACK, vhv(276));
    b.wire(`${bz}:1`, 'uno:GND.3', BLACK, around(590, 258, 522));
    b.wire(`${bz}:2`, 'uno:3', ORANGE, vhv(276));
    return b.done(`// Click the motion sensor to walk past it: the alarm goes off
const int SENSOR = 7;
const int BUZZER = 3;

void setup() {
  pinMode(SENSOR, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  if (digitalRead(SENSOR) == HIGH) {    // stays HIGH for 5 seconds
    digitalWrite(LED_BUILTIN, HIGH);
    tone(BUZZER, 880, 150);
    delay(150);
    digitalWrite(LED_BUILTIN, LOW);
    delay(150);
  }
}
`);
  },

  'Joystick and Servo': () => {
    const b = new Builder();
    const joy = b.part('joystick', 330, 120);
    const s = b.part('servo', 630, 200);
    b.wire(`${joy}:GND`, 'uno:GND.2', BLACK, sideDown(290, 515));
    b.wire(`${joy}:VCC`, 'uno:5V', RED, sideDown(282, 521));
    b.wire(`${joy}:VRx`, 'uno:A0', GREEN, sideDown(274, 527));
    b.wire(`${joy}:SW`, 'uno:A2', BLUE, sideDown(266, 533));
    b.wire(`${s}:PWM`, 'uno:9', ORANGE, (A, B) => [[600, A.y], [600, 285], [B.x, 285]]);
    b.wire(`${s}:V+`, 'uno:5V', RED, (A, B) => [[610, A.y], [610, 540], [B.x, 540]]);
    b.wire(`${s}:GND`, 'uno:GND.1', BLACK, (A, B) => [[595, A.y], [595, 275], [B.x, 275]]);
    return b.done(`// The joystick turns the servo. Press the stick and the L LED lights up
#include <Servo.h>

const int STICK = A0;                         // left and right
const int BUTTON = A2;
Servo servo;

void setup() {
  servo.attach(9);
  pinMode(BUTTON, INPUT_PULLUP);              // LOW while the stick is pressed
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  int x = analogRead(STICK);                  // 0 to 1023, about 512 in the middle
  servo.write(map(x, 0, 1023, 0, 180));
  digitalWrite(LED_BUILTIN, digitalRead(BUTTON) == LOW);
  delay(15);
}
`);
  },

  'Relay and 9V LED': () => {
    const b = new Builder();
    const bb = breadboard(b);
    const relay = b.part('relay', 80, 50);
    const bat = b.part('battery', 110, 196);
    b.onBoard('led', 'A', bb, 'f14', { color: 'green' });
    b.onBoard('resistor', '1', bb, 'g7', { value: '1000' });
    b.wire(`${bb}:j7`, `${bb}:bn7`, BLACK);
    b.wire(`${bb}:j14`, `${bb}:bp14`, RED);
    b.wire(`${bat}:+`, `${relay}:COM`, RED, (A, B) => [[98, A.y], [98, 170], [268, 170], [268, B.y]]);
    b.wire(`${relay}:NO`, `${bb}:bp2`, RED, (A, B) => [[276, A.y], [276, 262], [B.x, 262]]);
    b.wire(`${bat}:-`, `${bb}:bn3`, BLACK, (A, B) => [[98, A.y], [98, 270], [B.x, 270]]);
    b.wire(`${relay}:IN`, 'uno:7', GREEN, sideDown(68, 284));
    b.wire(`${relay}:GND`, 'uno:GND.2', BLACK, sideDown(60, 515));
    b.wire(`${relay}:VCC`, 'uno:5V', RED, sideDown(52, 523));
    return b.done(`// A relay is a switch: pin 7 turns a separate 9V circuit on and off
const int RELAY = 7;

void setup() {
  pinMode(RELAY, OUTPUT);
}

void loop() {
  digitalWrite(RELAY, HIGH);    // COM touches NO: current flows through the LED
  delay(2000);
  digitalWrite(RELAY, LOW);     // COM goes back to NC: the LED is off
  delay(2000);
}
`);
  },

  '7-Segment Counter': () => {
    const b = new Builder();
    const d = b.part('sevenSegment', 460, 150);
    const r = b.part('resistor', 362, 116.3, { value: '330' });
    b.wire(`${d}:COM.2`, `${r}:2`, BLACK, (A, B) => [[A.x, B.y]]);
    b.wire(`${r}:1`, 'uno:12', BLACK, (A, B) => [[352, A.y], [352, 290], [B.x, 290]]);
    b.wire(`${d}:F`, 'uno:11', BLUE, (A, B) => [[A.x, 134], [436, 134], [436, 282], [B.x, 282]]);
    b.wire(`${d}:G`, 'uno:10', ORANGE, (A, B) => [[A.x, 143], [446, 143], [446, 274], [B.x, 274]]);
    b.wire(`${d}:E`, 'uno:9', PURPLE, vhv(265));
    b.wire(`${d}:D`, 'uno:8', GREEN, vhv(265));
    b.wire(`${d}:C`, 'uno:7', YELLOW, vhv(265));
    b.wire(`${d}:DP`, 'uno:6', BLUE, vhv(265));
    b.wire(`${d}:B`, 'uno:5', ORANGE, (A, B) => [[A.x, 143], [517, 143], [517, 274], [B.x, 274]]);
    b.wire(`${d}:A`, 'uno:4', GREEN, (A, B) => [[A.x, 134], [527, 134], [527, 282], [B.x, 282]]);
    return b.done(`// Counts from 0 to 9 on a 7-segment display
#include <SevSeg.h>

SevSeg display;

void setup() {
  byte digitPins[] = {12};                            // COM
  byte segmentPins[] = {4, 5, 7, 8, 9, 11, 10, 6};    // A, B, C, D, E, F, G, DP
  display.begin(COMMON_CATHODE, 1, digitPins, segmentPins, false);   // false: the resistor is on COM
}

void loop() {
  int seconds = millis() / 1000;
  display.setNumber(seconds % 10);
  display.refreshDisplay();      // lights one segment after the other, so call it all the time
}
`);
  },

  '4-Digit Stopwatch': () => {
    const b = new Builder();
    const d = b.part('sevenSegment4', 400, 150);
    const over = (x, y1, y2) => (A, B) => [[A.x, y1], [x, y1], [x, y2], [B.x, y2]];
    const digit = (pin, x, y, near) => {
      const r = b.part('resistor', x, y - 5.7, { value: '330' });
      b.wire(`${d}:${pin}`, `${r}:${near}`, BLACK, (A, B) => [[A.x, B.y]]);
      return `${r}:${near === '1' ? 2 : 1}`;
    };
    b.wire(digit('DIG1', 396, 138, '2'), 'uno:10', BLACK, (A, B) => [[388, A.y], [388, 256], [B.x, 256]]);
    b.wire(`${d}:A`, 'uno:11', GREEN, over(379, 126, 265));
    b.wire(`${d}:F`, 'uno:12', BLUE, over(370, 117, 274));
    b.wire(digit('DIG2', 396, 104, '2'), 'uno:13', BLACK, (A, B) => [[361, A.y], [361, 283], [B.x, 283]]);
    b.wire(`${d}:E`, 'uno:9', PURPLE, vhv(256));
    b.wire(`${d}:D`, 'uno:8', GREEN, vhv(256));
    b.wire(`${d}:DP`, 'uno:7', BLUE, vhv(256));
    b.wire(`${d}:C`, 'uno:6', YELLOW, vhv(256));
    b.wire(`${d}:G`, 'uno:5', ORANGE, vhv(256));
    b.wire(digit('DIG4', 522, 238, '1'), 'uno:4', BLACK, (A, B) => [[592, A.y], [592, 262], [B.x, 262]]);
    b.wire(`${d}:B`, 'uno:3', ORANGE, over(602, 138, 272));
    b.wire(digit('DIG3', 516, 124, '1'), 'uno:2', BLACK, (A, B) => [[612, A.y], [612, 282], [B.x, 282]]);
    return b.done(`// A stopwatch with tenths of a second on a 4-digit display
#include <SevSeg.h>

SevSeg display;

void setup() {
  byte digitPins[] = {10, 13, 2, 4};                  // DIG1, DIG2, DIG3, DIG4
  byte segmentPins[] = {11, 3, 6, 8, 9, 12, 5, 7};    // A, B, C, D, E, F, G, DP
  display.begin(COMMON_CATHODE, 4, digitPins, segmentPins, false);   // false: the resistors are on the digits
  display.setBrightness(90);
}

void loop() {
  display.setNumber(millis() / 100, 1);   // 123 is shown as 12.3
  display.refreshDisplay();               // lights one segment after the other, so call it all the time
}
`);
  },

  'Keypad Lock': () => {
    const b = new Builder();
    const k = b.part('keypad', 365, -90);
    const s = b.part('servo', 640, 200);
    ['R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4'].forEach((pin, i) => b.wire(`${k}:${pin}`, `uno:${9 - i}`, [ORANGE, YELLOW, GREEN, BLUE, PURPLE, ORANGE, YELLOW, GREEN][i], mid));
    b.wire(`${s}:GND`, 'uno:GND.3', BLACK, sideDown(600, 517));
    b.wire(`${s}:V+`, 'uno:5V', RED, sideDown(610, 525));
    b.wire(`${s}:PWM`, 'uno:A0', ORANGE, sideDown(620, 533));
    return b.done(`// Type 1234 and then #: the servo opens the lock
#include <Keypad.h>
#include <Servo.h>

char keys[4][4] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};
byte rowPins[4] = {9, 8, 7, 6};       // R1 to R4
byte colPins[4] = {5, 4, 3, 2};       // C1 to C4
Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, 4, 4);

String code = "1234";
String typed = "";
Servo lock;

void setup() {
  Serial.begin(9600);
  lock.attach(A0);
  lock.write(0);
  Serial.println("Type the code, then #");
}

void loop() {
  char key = keypad.getKey();
  if (key == NO_KEY) return;

  if (key == '#') {
    if (typed == code) {
      Serial.println("Open");
      lock.write(90);
      delay(3000);
      lock.write(0);
      Serial.println("Closed again");
    } else {
      Serial.println("Wrong code");
    }
    typed = "";
  } else if (key == '*') {            // start again
    typed = "";
    Serial.println("Cleared");
  } else {
    typed += key;
    Serial.println(typed);
  }
}
`);
  },

  'OLED Display': () => {
    const b = new Builder();
    const oled = b.part('oled', 380, 130);
    b.wire(`${oled}:GND`, 'uno:GND.2', BLACK, around(290, 118, 515));
    b.wire(`${oled}:VCC`, 'uno:5V', RED, around(282, 110, 521));
    b.wire(`${oled}:SCL`, 'uno:A5', YELLOW, around(274, 102, 527));
    b.wire(`${oled}:SDA`, 'uno:A4', BLUE, around(266, 94, 533));
    return b.done(`// Text and a bouncing ball on an OLED display: SDA → A4, SCL → A5
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);
int x = 20, y = 40;                    // where the ball is
int stepX = 2, stepY = 1;

void setup() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(WHITE);
  display.setTextSize(2);
}

void loop() {
  display.clearDisplay();
  display.setCursor(30, 0);
  display.print("Hello!");
  display.drawRect(0, 18, 128, 46, WHITE);
  display.fillCircle(x, y, 4, WHITE);
  display.display();                   // now the display shows what was drawn

  x += stepX;
  y += stepY;
  if (x < 8 || x > 119) stepX = -stepX;
  if (y < 26 || y > 56) stepY = -stepY;
}
`);
  },

  'NeoPixel Ring': () => {
    const b = new Builder();
    const ring = b.part('pixelRing', 385, 110, { count: 16 });
    b.wire(`${ring}:GND`, 'uno:GND.1', BLACK, vhv(280));
    b.wire(`${ring}:VCC`, 'uno:5V', RED, around(280, 265, 522));
    b.wire(`${ring}:DIN`, 'uno:6', GREEN, vhv(280));
    return b.done(`// A rainbow runs round a ring of 16 NeoPixels, with only one pin
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel ring(16, 6, NEO_GRB + NEO_KHZ800);   // 16 LEDs on pin 6
unsigned int hue = 0;                                  // 0 to 65535: once through all colours

void setup() {
  ring.begin();
  ring.setBrightness(60);        // full light (255) needs more current than an Uno can give
}

void loop() {
  ring.rainbow(hue);
  ring.show();                   // now the colours go to the LEDs
  hue += 512;
  delay(20);
}
`);
  },

  'IR Remote': () => {
    const b = new Builder();
    b.part('irRemote', 640, 130);
    const v = b.part('irReceiver', 420, 165);
    b.wire(`${v}:GND`, 'uno:GND.1', BLACK, vhv(284));
    b.wire(`${v}:VCC`, 'uno:5V', RED, around(280, 270, 522));
    b.wire(`${v}:DAT`, 'uno:2', GREEN, vhv(276));
    return b.done(`// Press a key of the remote to see its code. The red key switches the L LED
#include <IRremote.hpp>

const int POWER = 0x45;                // the code of the red key
bool on = false;

void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);
  IrReceiver.begin(2);
}

void loop() {
  if (IrReceiver.decode()) {
    int key = IrReceiver.decodedIRData.command;
    bool held = IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT;
    if (!held) {
      Serial.print("0x");
      Serial.println(key, HEX);
      if (key == POWER) {
        on = !on;
        digitalWrite(LED_BUILTIN, on);
      }
    }
    IrReceiver.resume();               // ready for the next signal
  }
}
`);
  },

  'ESP32: Weather Station': () => {
    const b = new Builder('esp32');
    const bb = breadboard(b);
    b.onBoard('oled', 'GND', bb, 'j24');
    b.onBoard('dht11', 'DATA', bb, 'a7');
    b.wire(`${bb}:c8`, `${bb}:bp8`, RED);
    b.wire(`${bb}:c9`, `${bb}:bn9`, BLACK);
    b.wire(`${bb}:i24`, `${bb}:bn13`, BLACK, (A, B) => [[B.x, A.y]]);
    b.wire(`${bb}:h25`, `${bb}:bp11`, RED, (A, B) => [[B.x, A.y]]);
    b.wire('esp32:D22', `${bb}:g26`, YELLOW, (A, B) => [[422.4, A.y], [422.4, B.y]]);
    b.wire('esp32:D21', `${bb}:f27`, BLUE, (A, B) => [[432, A.y], [432, B.y]]);
    b.wire('esp32:GND.1', `${bb}:bn16`, BLACK, (A, B) => [[B.x, A.y]]);
    b.wire('esp32:3V3', `${bb}:bp17`, RED, (A, B) => [[B.x, A.y]]);
    b.wire('esp32:D27', `${bb}:b7`, GREEN, (A, B) => [[272, A.y], [272, B.y]]);
    return b.done(`// ESP32: a DHT11 and an OLED display. Select the DHT11 to change the weather
#include <DHT.h>
#include <Adafruit_SSD1306.h>

DHT dht(27, DHT11);
Adafruit_SSD1306 display(128, 64, &Wire, -1);   // SDA → D21, SCL → D22

void setup() {
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(WHITE);
}

void loop() {
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print("My weather station");
  display.setTextSize(2);
  display.setCursor(0, 20);
  display.print(temperature, 1);
  display.print(" C");
  display.setCursor(0, 46);
  display.print(humidity, 0);
  display.print(" %");
  display.display();
  delay(2000);
}
`);
  },
};

export const DEFAULT_PROJECT = 'Blink LED (breadboard)';

// Shared with src/course/ (lesson and course screenshot circuits)
export { Builder, breadboard, mid, vhv, around, sideDown, UX, UY, P, RED, BLACK, BLUE, GREEN, YELLOW, ORANGE, PURPLE };
