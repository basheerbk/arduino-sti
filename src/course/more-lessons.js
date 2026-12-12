// Class 1, Modules 2 to 4 and the bonus projects. Each entry holds everything about one lesson:
// the parts (see blocks.js), the code, and the words used in the app and on the printed handout.
//   blocks   [[part, options]] in the order they are built
//   first    a small sketch that tests the new part; `code` is the finished sketch
//   know     two [diagram, sentence] cards; diagrams are described in scripts/handout-lessons.mjs
//   how/fix  may use <b>
// Plain data only: scripts/make-handout.mjs reads this file in Node.

const LOOP = 'loop(): go back and do it again, forever';
const UNPLUG = 'Unplug the USB cable while you change wires.';
const RAILS = 'Never join the (+) rail to the (–) rail.';
const LCD_FIX = 'LCD lit but blank: turn the small screw on its back. Still blank: try 0x3F instead of 0x27.';
const step = (title, sub, tone = 'soft') => [title, sub, tone];

const LCD_TOP = `#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);`;

const LCD_START = `  lcd.init();
  lcd.backlight();`;

const READ_DISTANCE = `// Sends one ping and returns the distance in cm
float readDistance() {
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);
  long time = pulseIn(echoPin, HIGH, 30000); // echo time in microseconds
  return time * 0.0343 / 2; // there and back, so divide by 2
}`;

const DISTANCE_TEST = `int trigPin = 12;
int echoPin = 11;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  Serial.begin(9600);
}

void loop() {
  Serial.println(readDistance());
  delay(200);
}

${READ_DISTANCE}`;

export const MORE = {
  c01: {
    number: 1, module: 'Introduction', title: 'Getting Started', project: 'Blink',
    headline: 'Meet the Arduino', lead: 'Upload your first program and make the board blink.',
    example: 'A washing machine, a toy car, a lift. Each one has a small computer inside that follows a program. The Arduino Uno is a small computer you can program yourself.',
    goals: ['Name the main parts of the Uno', 'Upload a program', 'Tell setup() from loop()', 'Change the blink speed'],
    blocks: [],
    picture: { chain: [step('You', 'write the code'), step('Computer', 'Arduino IDE'), step('Arduino Uno', 'runs it', 'dark')], labels: ['type', 'USB cable'] },
    know: [
      [{ chain: [step('setup()', 'once', 'dark'), step('loop()', 'forever', 'warm')] }, 'Every Arduino program has these two parts.'],
      [{ chain: [step('HIGH', 'on', 'warm'), step('LOW', 'off', 'grey')], plain: true }, 'A digital pin has two states.'],
    ],
    handSteps: ['Put the Arduino on a dry table, not on metal.', 'Find the USB socket, the row of digital pins 0 to 13, and the power pins 5V and GND.', 'Find the small light marked <b>L</b>. It is joined to <b>pin 13</b>.', 'You need no wires today.'],
    buildTitle: 'Look at the board', path: ['From your idea to the light', { chain: [step('Code', ''), step('Verify', ''), step('Upload', '', 'dark'), step('L blinks', '', 'warm')] }],
    flow: { flow: [step('setup()', 'runs once', 'dark'), step('L on', 'HIGH', 'warm'), step('Wait', '1 second'), step('L off', 'LOW', 'grey'), step('Wait', '1 second')], back: 1, note: LOOP },
    first: `void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
}`,
    firstStep: ['Turn the light on', 'LED_BUILTIN is the light marked L. Make it an output, then turn it on.'],
    code: `// Blink: turns the built-in LED on and off

void setup() {
  pinMode(LED_BUILTIN, OUTPUT); // the light marked L
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH); // light on
  delay(1000); // wait 1 second
  digitalWrite(LED_BUILTIN, LOW); // light off
  delay(1000); // wait 1 second
}`,
    fullStep: ['Make it blink', 'Wait a second, turn it off and wait again.'],
    run: 'Press Start Simulation. The light marked L blinks. Change 1000 to 200 and run it again.',
    see: 'The small light marked <b>L</b> is on for 1 second and off for 1 second.',
    how: ['<b>setup()</b> runs once, when the board starts.', '<b>loop()</b> runs again and again.', '<b>delay(1000)</b> waits 1000 milliseconds, which is 1 second.'],
    fix: ['No port in the list: try another USB cable. Some only carry power.', 'Error when you verify: look for a missing <b>;</b> or bracket.', 'Upload fails: check the board and the port.'],
    safe: ['Keep the board away from water and metal.', 'Hold it by the edges.', 'Use the USB port of a computer, not a damaged charger.'],
    challenge: ['Make it blink faster.', 'Long on, short off.', 'Blink three times, then pause.'],
    quiz: ['Which part of the code runs only once?', 'How many milliseconds are in 2 seconds?', 'What does Upload do?'],
  },

  // ================================================================ Module 2: sensors and display

  c08: {
    number: 8, module: 'Module 2', title: 'Potentiometer', project: 'Dimmer',
    headline: 'Turn the knob', lead: 'Read a knob and use it to dim a light.',
    example: 'A fan speed dial, a speaker volume knob. You turn it a little and it changes a little. A button cannot do that.',
    goals: ['Read a value with analogRead()', 'Dim an LED with analogWrite()', 'Change a range with map()', 'Watch values in the Serial Monitor'],
    blocks: [['power'], ['led', { pin: 9 }], ['pot', { col: 25, pin: 'A0' }]],
    picture: { chain: [step('Knob', 'input'), step('Arduino Uno', 'changes the range', 'dark'), step('LED', 'output', 'warm')], labels: ['A0: 0 to 1023', 'pin 9: 0 to 255'] },
    know: [
      [{ chain: [step('0 V', 'reads 0', 'grey'), step('2.5 V', 'reads 512'), step('5 V', 'reads 1023', 'warm')], plain: true }, 'An analog pin measures voltage as a number.'],
      [{ chain: [step('0–1023', 'knob'), step('map()', '', 'dark'), step('0–255', 'light', 'warm')] }, 'map() changes one range into another.'],
    ],
    path: ['From knob to light', { chain: [step('Turn', ''), step('analogRead', ''), step('map', '', 'dark'), step('analogWrite', '', 'warm')] }],
    flow: { flow: [step('setup()', 'runs once', 'dark'), step('Read', 'the knob'), step('Map', '0 to 255'), step('Set the light', 'pin 9', 'warm'), step('Wait', '50 ms', 'grey')], back: 1, note: LOOP },
    first: `int potPin = A0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  int value = analogRead(potPin);
  Serial.println(value);
  delay(50);
}`,
    firstStep: ['Read the knob', 'Print the value of A0. Run it, turn the knob and watch the number in the Serial Monitor.'],
    code: `// Dimmer: the knob sets how bright the LED is

int potPin = A0;
int ledPin = 9; // a pin marked ~ can dim

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int value = analogRead(potPin); // 0 to 1023
  int brightness = map(value, 0, 1023, 0, 255); // 0 to 255
  analogWrite(ledPin, brightness);
  Serial.println(value);
  delay(50);
}`,
    fullStep: ['Dim the LED', 'Change the range from 0–1023 to 0–255 and send it to the LED.'],
    run: 'Press Start Simulation and turn the knob. The LED gets brighter and dimmer.', serial: true,
    see: 'The LED gets brighter as you turn the knob one way and dimmer the other way.',
    how: ['<b>analogRead()</b> gives 0 for 0 V and 1023 for 5 V.', '<b>analogWrite()</b> switches the pin very fast, so the LED looks dimmer. This is called PWM.', 'Only pins marked <b>~</b> can do this.'],
    fix: ['LED is only on or off: use a pin marked ~.', 'Values jump around: push the legs fully into the breadboard.', 'It works backwards: swap the two outer legs.'],
    safe: ['Never connect the middle leg to 5V or GND.', RAILS, UNPLUG],
    challenge: ['Make the knob work the other way round.', 'Use the knob to set the blink speed.', 'Add a second LED that gets dimmer as the first gets brighter.'],
    quiz: ['What is the largest number analogRead() gives?', 'What does map() do?', 'Why do we use pin 9 and not pin 8?'],
  },

  c09: {
    number: 9, module: 'Module 2', title: 'LDR Light Sensor', project: 'Night light',
    headline: 'Light up the dark', lead: 'A light that switches itself on when it gets dark.',
    example: 'Some lamps switch on by themselves in the evening. They have a light sensor inside.',
    goals: ['Read a light sensor', 'Choose a limit from real readings', 'Use if and else', 'Build a night light'],
    blocks: [['power'], ['led', { pin: 8 }], ['ldr', { pin: 'A0' }]],
    picture: { chain: [step('LDR module', 'sees the light'), step('Arduino Uno', 'compares', 'dark'), step('LED', 'night light', 'warm')], labels: ['A0: a number', 'pin 8: on / off'] },
    know: [
      [{ chain: [step('Bright', 'low number', 'warm'), step('Dark', 'high number', 'dark')], plain: true }, 'On this module, the number goes up as it gets darker.'],
      [{ chain: [step('reading', ''), step('limit', '500', 'warm'), step('on or off', '', 'dark')] }, 'The program compares the reading with a limit.'],
    ],
    path: ['From dark to light', { chain: [step('It gets dark', ''), step('Number goes up', ''), step('Over the limit?', '', 'dark'), step('LED on', '', 'warm')] }],
    flow: { flow: [step('setup()', 'runs once', 'dark'), step('Read', 'the light'), step('Over 500?', 'compare'), step('LED', 'on or off', 'warm'), step('Wait', '0.2 s', 'grey')], back: 1, note: LOOP },
    first: `int ldrPin = A0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(ldrPin);
  Serial.println(light);
  delay(200);
}`,
    firstStep: ['Read the light', 'Print the reading. Write down the number in bright light and the number in the dark.'],
    code: `// Night light: the LED turns on when it gets dark

int ldrPin = A0;
int ledPin = 8;
int limit = 500; // choose a number between bright and dark

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(ldrPin); // high number = dark
  Serial.println(light);

  if (light > limit) {
    digitalWrite(ledPin, HIGH); // dark: light on
  } else {
    digitalWrite(ledPin, LOW); // bright: light off
  }
  delay(200);
}`,
    fullStep: ['Switch the LED', 'Choose a limit between your two numbers. Above it, the LED is on.'],
    run: 'Press Start Simulation, select the LDR module and lower the light.', serial: true,
    see: 'Cover the sensor and the LED turns on. Uncover it and the LED turns off.',
    how: ['An LDR changes its resistance when light falls on it.', 'The module turns that into a voltage for A0.', '<b>if</b> runs when the condition is true, <b>else</b> when it is not.'],
    fix: ['Always on or always off: choose a new limit from your own readings.', 'It works backwards: change &gt; to &lt;.', 'Number never changes: check that AO goes to A0.'],
    safe: ['Do not look straight at a bright lamp while testing.', RAILS, UNPLUG],
    challenge: ['Change the limit for your room.', 'Use pin 9 to make the LED brighter as it gets darker.', 'Use two limits so the LED does not flicker in the evening.'],
    quiz: ['Does the number go up or down in the dark?', 'What is a limit?', 'When does the else part run?'],
  },

  c10: {
    number: 10, module: 'Module 2', title: 'Sound Sensor', project: 'Clap switch',
    headline: 'Clap your hands', lead: 'Clap once for light, clap again for dark.',
    example: 'Some lamps and toys react when you clap. A microphone hears a loud sound and the program flips a switch.',
    goals: ['Read a sound sensor', 'Flip a value with !', 'Ignore the echo of one clap', 'Set the sensitivity'],
    blocks: [['power'], ['led', { pin: 8 }], ['sound', { pin: 2 }]],
    picture: { chain: [step('Sound sensor', 'hears a clap'), step('Arduino Uno', 'flips the switch', 'dark'), step('LED', 'on or off', 'warm')], labels: ['pin 2', 'pin 8'] },
    know: [
      [{ waves: [['one clap', 1]] }, 'DO is HIGH for a short moment when the sound is loud.'],
      [{ chain: [step('off', '', 'grey'), step('clap', ''), step('on', '', 'warm')] }, 'Each clap changes off to on, or on to off.'],
    ],
    path: ['From clap to light', { chain: [step('Clap', ''), step('DO goes HIGH', ''), step('Flip ledOn', '', 'dark'), step('LED changes', '', 'warm')] }],
    flow: { flow: [step('setup()', 'runs once', 'dark'), step('Loud?', 'pin 2'), step('Flip', 'if yes', 'warm'), step('Wait', '0.3 s', 'grey')], back: 1, note: LOOP },
    first: `int soundPin = 2;
int ledPin = 8;

void setup() {
  pinMode(soundPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, digitalRead(soundPin));
}`,
    firstStep: ['Hear a sound', 'The LED copies the sensor, so it flashes for a moment on every loud sound.'],
    code: `// Clap switch: each clap turns the LED on or off

int soundPin = 2;
int ledPin = 8;
bool ledOn = false; // is the LED on?

void setup() {
  pinMode(soundPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  if (digitalRead(soundPin) == HIGH) { // a loud sound
    ledOn = !ledOn; // flip it
    digitalWrite(ledPin, ledOn);
    delay(300); // ignore the echo of the same clap
  }
}`,
    fullStep: ['Make it a switch', 'Now each clap flips the LED, and it stays that way.'],
    run: 'Press Start Simulation, select the sound sensor and press Clap.',
    see: 'The first clap turns the LED on. The next clap turns it off.',
    how: ['The sensor has a small microphone.', '<b>DO</b> tells you “loud” or “not loud”.', '<b>!ledOn</b> means the opposite of ledOn.', 'The wait stops one clap from counting twice.'],
    fix: ['Never reacts: turn the small screw on the sensor, a little at a time.', 'Always on: turn the screw the other way.', 'Works backwards: some sensors go LOW on a clap. Change HIGH to LOW.'],
    safe: ['Do not blow hard into the microphone.', RAILS, UNPLUG],
    challenge: ['Change how long it ignores the echo.', 'Blink three times on each clap.', 'Switch only when there are two claps within one second.'],
    quiz: ['What does DO do when it is loud?', 'What does !ledOn mean?', 'Why do we wait after a clap?'],
  },

  c11: {
    number: 11, module: 'Module 2', title: 'LCD Display', project: 'Hello screen',
    headline: 'Write on a screen', lead: 'Show your own words on a 16×2 LCD.',
    example: 'A ticket machine, a microwave, a petrol pump. They show a few words or numbers on a small screen.',
    goals: ['Wire an LCD with four wires', 'Use a library', 'Choose where text appears', 'Show a number that changes'],
    blocks: [['lcdOnly']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Computer', 'your code'), step('Arduino Uno', 'sends the text', 'dark'), step('LCD', '2 rows of 16', 'warm')], labels: ['USB cable', 'SDA and SCL'] },
    know: [
      [{ chain: [step('GND', 'ground', 'dark'), step('VCC', '5V', 'warm'), step('SDA', 'A4'), step('SCL', 'A5')], plain: true }, 'I2C sends everything through two wires: SDA and SCL.'],
      [{ cells: [['0', 'H'], ['1', 'e'], ['2', 'l'], ['3', 'l'], ['4', 'o']], name: 'columns 0 to 15' }, 'setCursor(column, row) chooses the place. Counting starts at 0.'],
    ],
    path: ['From code to screen', { chain: [step('lcd.print', ''), step('SDA + SCL', '', 'dark'), step('Back board', ''), step('Letters', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start the LCD', 'dark'), step('Hello', 'row 0', 'warm'), step('Go to', 'row 1'), step('Seconds', 'print'), step('Wait', '0.2 s', 'grey')], back: 2, note: LOOP },
    first: `${LCD_TOP}

void setup() {
${LCD_START}
  lcd.print("Hello, Arduino!");
}

void loop() {

}`,
    firstStep: ['Say hello', 'Start the LCD, turn on its light and print your text.'],
    code: `// LCD: text on row 0 and a counter on row 1

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2); // address, columns, rows

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.print("Hello, Arduino!");
}

void loop() {
  lcd.setCursor(0, 1); // column 0, row 1
  lcd.print("Seconds: ");
  lcd.print(millis() / 1000);
  delay(200);
}`,
    fullStep: ['Count the seconds', 'Move to the second row and print how long the Arduino has been on.'],
    run: 'Press Start Simulation. The second row counts the seconds.',
    see: 'The first row says <b>Hello, Arduino!</b> and the second row counts the seconds.',
    how: ['A <b>library</b> is code that someone has already written for you.', '<b>lcd.print()</b> writes at the cursor.', '<b>millis()</b> gives the time since the board started, in milliseconds.'],
    fix: [LCD_FIX, 'Not lit at all: check GND and VCC.', 'Error about LiquidCrystal_I2C: install the library.'],
    safe: ['Check GND and VCC before you plug in the USB cable.', 'Do not press on the glass.', UNPLUG],
    challenge: ['Show your name.', 'Put the text in the middle of the row.', 'Make the text move across the screen.'],
    quiz: ['How many letters fit on one row?', 'Which two pins carry the data?', 'What does lcd.setCursor(0, 1) do?'],
  },

  c12: {
    number: 12, module: 'Module 2', title: 'DHT11 Temperature', project: 'Mini weather station',
    headline: 'Measure the weather', lead: 'Show temperature and humidity on the LCD.',
    example: 'An air conditioner knows how warm the room is. A weather app shows the humidity. Both start with a sensor.',
    goals: ['Read temperature and humidity', 'Use float for decimals', 'Check for a bad reading', 'Show two values on an LCD'],
    blocks: [['power'], ['dht', { col: 14, pin: 12 }], ['lcd']], libraries: ['LiquidCrystal I2C', 'DHT sensor library'],
    picture: { chain: [step('DHT11', 'measures'), step('Arduino Uno', 'reads every 2 s', 'dark'), step('LCD', 'shows it', 'warm')], labels: ['pin 12', 'A4 and A5'] },
    know: [
      [{ chain: [step('°C', 'how warm', 'warm'), step('%', 'water in the air')], plain: true }, 'One sensor gives two readings.'],
      [{ bar: [['read', 1, '#22a06b'], ['wait 2 s', 4, '#8a949b'], ['read', 1, '#22a06b']] }, 'The DHT11 is slow. Give it 2 seconds.'],
    ],
    path: ['From air to screen', { chain: [step('Air', ''), step('DHT11', ''), step('Arduino', '', 'dark'), step('LCD', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start both', 'dark'), step('Read', 'DHT11'), step('Is it good?', 'isnan()'), step('Show', 'on the LCD', 'warm'), step('Wait', '2 seconds', 'grey')], back: 1, note: LOOP },
    first: `#include <DHT.h>

DHT dht(12, DHT11);

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  Serial.println(dht.readTemperature());
  delay(2000);
}`,
    firstStep: ['Read the sensor', 'Print the temperature every 2 seconds in the Serial Monitor.'],
    code: `// Mini weather station: DHT11 readings on the LCD

#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

DHT dht(12, DHT11); // the S leg is on pin 12
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  lcd.clear();
  if (isnan(temperature) || isnan(humidity)) { // no answer
    lcd.print("Sensor error");
  } else {
    lcd.print("Temp: ");
    lcd.print(temperature, 0);
    lcd.print(" C");
    lcd.setCursor(0, 1);
    lcd.print("Humidity: ");
    lcd.print(humidity, 0);
    lcd.print(" %");
  }
  delay(2000); // the DHT11 needs 2 seconds
}`,
    fullStep: ['Show it on the LCD', 'Read both values. If the reading is good, show it on the two rows.'],
    run: 'Press Start Simulation, then select the DHT11 and change the temperature.', serial: true,
    see: 'The first row shows the temperature and the second row the humidity.',
    how: ['<b>float</b> holds a number with a decimal point.', '<b>isnan()</b> means “is not a number”. It is true when the sensor does not answer.', 'Humidity is how much water is in the air, in percent.'],
    fix: ['“Sensor error”: check S goes to pin 12 and the three legs are in the right order.', LCD_FIX, 'Error about DHT.h: install the DHT sensor library.'],
    safe: ['Keep the sensor dry. To test it, breathe near it.', RAILS, UNPLUG],
    challenge: ['Show the temperature in Fahrenheit.', 'Turn on the L light above 30 °C.', 'Remember and show the highest temperature.'],
    quiz: ['Which two things does the DHT11 measure?', 'Why do we wait 2 seconds?', 'What does isnan() check?'],
  },

  c13: {
    number: 13, module: 'Module 2', title: 'Project: Room Monitor', project: 'Room monitor',
    headline: 'Watch your room', lead: 'A project that shows temperature and light, and warns you when it is hot.',
    example: 'Museums, hospitals and greenhouses watch their rooms all day. An alarm sounds when something is wrong.',
    goals: ['Join two sensors in one program', 'Show both on one screen', 'Sound an alarm above a limit', 'Test one part at a time'],
    blocks: [['power'], ['dht', { col: 7, pin: 12 }], ['buzzer', { col: 20, pin: 8 }], ['ldr', { pin: 'A0' }], ['lcd']], libraries: ['LiquidCrystal I2C', 'DHT sensor library'],
    picture: { chain: [step('DHT11 + LDR', 'inputs'), step('Arduino Uno', 'decides', 'dark'), step('LCD + buzzer', 'outputs', 'warm')], labels: ['pin 12, A0', 'A4, A5, 8'] },
    know: [
      [{ chain: [step('1', 'DHT11'), step('2', 'LDR'), step('3', 'LCD'), step('4', 'buzzer')] }, 'Build and test in this order.'],
      [{ chain: [step('up to 30 °C', 'quiet'), step('over 30 °C', 'beep', 'warm')], plain: true }, 'The limit decides when the alarm sounds.'],
    ],
    path: ['Plan of the system', { chain: [step('Sensors', ''), step('Arduino', '', 'dark'), step('Screen', '', 'warm'), step('Alarm if hot', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start all', 'dark'), step('Read', 'both sensors'), step('Show', 'on the LCD', 'warm'), step('Too hot?', 'beep'), step('Wait', '2 seconds', 'grey')], back: 1, note: LOOP },
    first: `#include <DHT.h>

DHT dht(12, DHT11);
int ldrPin = A0;

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  Serial.println(dht.readTemperature());
  Serial.println(analogRead(ldrPin));
  delay(2000);
}`,
    firstStep: ['Test the sensors', 'Print both readings first. If one is wrong, fix its wires before going on.'],
    code: `// Room monitor: temperature and light on the LCD, beep when it is hot

#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

DHT dht(12, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);
int ldrPin = A0;
int buzzerPin = 8;
int hot = 30; // beep above this temperature

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {
  float temperature = dht.readTemperature();
  int light = map(analogRead(ldrPin), 1023, 0, 0, 100); // dark = 0 %

  lcd.clear();
  lcd.print("Temp:  ");
  lcd.print(temperature, 0);
  lcd.print(" C");
  lcd.setCursor(0, 1);
  lcd.print("Light: ");
  lcd.print(light);
  lcd.print(" %");

  if (temperature > hot) {
    tone(buzzerPin, 1000, 300); // too hot: beep
  }
  delay(2000);
}`,
    fullStep: ['The whole monitor', 'Show both readings on the LCD and beep when it is hot.'],
    run: 'Press Start Simulation, then raise the DHT11 temperature above 30 °C.', serial: true,
    see: 'The LCD shows temperature and light. Above 30 °C the buzzer beeps every 2 seconds.',
    how: ['The program reads the inputs, shows them and then decides.', '<b>map()</b> turns the light reading into a percentage.', 'A name like <b>hot</b> is easier to change than a number hidden in the code.'],
    fix: ['Test the DHT11, then the LDR, then the LCD, then the buzzer.', 'Temperature shows nan: check the wire to pin 12.', LCD_FIX],
    safe: ['Do not heat the sensor with a flame.', RAILS, UNPLUG],
    challenge: ['Change the alarm temperature.', 'Show the humidity as well.', 'Beep faster the hotter it gets.'],
    quiz: ['Which parts are inputs?', 'Which parts are outputs?', 'What happens above 30 °C?'],
  },

  // ================================================================ Module 3: distance and motion

  c14: {
    number: 14, module: 'Module 3', title: 'IR Sensor Counter', project: 'Visitor counter',
    headline: 'Count what passes', lead: 'Count every object that passes a sensor.',
    example: 'A shop counts its visitors. A factory counts boxes on a belt. Nobody has to write anything down.',
    goals: ['Detect an object with infrared light', 'Count each object once', 'Remember the last reading', 'Add one with ++'],
    blocks: [['power'], ['ir', { col: 8, pin: 12 }], ['buzzer', { col: 20, pin: 8 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('IR sensor', 'sees an object'), step('Arduino Uno', 'counts', 'dark'), step('LCD + buzzer', 'show and beep', 'warm')], labels: ['pin 12', 'A4, A5, 8'] },
    know: [
      [{ chain: [step('Object', 'LOW', 'warm'), step('Nothing', 'HIGH', 'grey')], plain: true }, 'The sensor gives LOW when something is in front.'],
      [{ waves: [['one object', 1]] }, 'Count only when the reading changes, not all the time it is there.'],
    ],
    path: ['From object to number', { chain: [step('Object', ''), step('OUT goes LOW', ''), step('count++', '', 'dark'), step('LCD', '', 'warm')] }],
    flow: { flow: [step('setup()', 'show 0', 'dark'), step('Read', 'pin 12'), step('Just arrived?', 'HIGH → LOW'), step('Add 1', 'and beep', 'warm'), step('Remember', 'last reading', 'grey')], back: 1, note: LOOP },
    first: `int irPin = 12;

void setup() {
  pinMode(irPin, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  bool object = digitalRead(irPin) == LOW;
  digitalWrite(LED_BUILTIN, object);
}`,
    firstStep: ['Test the sensor', 'The light marked L turns on while something is in front of the sensor.'],
    code: `// Visitor counter: adds one for every object

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int irPin = 12;
int buzzerPin = 8;
int count = 0;
int last = HIGH; // the last reading

void setup() {
  pinMode(irPin, INPUT);
  lcd.init();
  lcd.backlight();
  lcd.print("Count: 0");
}

void loop() {
  int now = digitalRead(irPin); // LOW = object in front

  if (now == LOW && last == HIGH) { // it just arrived
    count++;
    lcd.setCursor(7, 0);
    lcd.print(count);
    tone(buzzerPin, 1000, 100);
  }
  last = now;
  delay(20);
}`,
    fullStep: ['Count on the LCD', 'Add one only when the reading changes from HIGH to LOW.'],
    run: 'Press Start Simulation and click the IR sensor to put an object in front. Click again to take it away.',
    see: 'Each time something comes in front of the sensor, the number goes up by one and the buzzer beeps.',
    how: ['The sensor sends out infrared light, which we cannot see.', 'An object sends some of it back.', '<b>count++</b> means count = count + 1.'],
    fix: ['Always sees something: turn the small screw on the sensor.', 'Black objects are harder to see. Try a white one.', LCD_FIX],
    safe: ['Keep strong sunlight off the sensor. It confuses it.', RAILS, UNPLUG],
    challenge: ['Beep with a different sound.', 'Show “Full” after 10 visitors.', 'Use two sensors to count people in and people out.'],
    quiz: ['What does the sensor give when it sees an object?', 'What does count++ do?', 'Why do we remember the last reading?'],
  },

  c15: {
    number: 15, module: 'Module 3', title: 'Ultrasonic Distance', project: 'Digital ruler',
    headline: 'Measure with sound', lead: 'Find how far away something is, without touching it.',
    example: 'A bat finds its way in the dark by listening for echoes. Parking sensors on a car do the same.',
    goals: ['Explain how an echo gives distance', 'Use pulseIn() to time it', 'Write your own function', 'Show the distance in cm'],
    blocks: [['power'], ['ultrasonic', { col: 13, pin: [12, 11] }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Ultrasonic', 'ping and echo'), step('Arduino Uno', 'times it', 'dark'), step('LCD', 'distance', 'warm')], labels: ['pins 12, 11', 'A4 and A5'] },
    know: [
      [{ chain: [step('Sensor', 'sends', 'dark'), step('Object', 'sends back', 'warm')] }, 'The time until the echo tells the distance.'],
      [{ chain: [step('time', 'µs'), step('× 0.0343', 'speed'), step('÷ 2', 'there and back', 'warm')] }, 'Sound travels 0.0343 cm in one microsecond.'],
    ],
    path: ['From ping to number', { chain: [step('Trig: ping', ''), step('Echo: time', ''), step('Calculate', '', 'dark'), step('LCD', '', 'warm')] }],
    flow: { flow: [step('setup()', 'pins, LCD', 'dark'), step('Ping', '10 µs'), step('Time it', 'pulseIn()'), step('Show cm', 'on the LCD', 'warm'), step('Wait', '0.2 s', 'grey')], back: 1, note: LOOP },
    first: DISTANCE_TEST, firstStep: ['Test the sensor', 'The function readDistance() sends a ping and times the echo. Print the result.'],
    code: `// Digital ruler: distance in cm on the LCD

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int trigPin = 12;
int echoPin = 11;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  lcd.init();
  lcd.backlight();
  lcd.print("Distance:");
}

void loop() {
  float distance = readDistance();
  lcd.setCursor(0, 1);
  lcd.print(distance, 1);
  lcd.print(" cm    "); // spaces clear old digits
  delay(200);
}

${READ_DISTANCE}`,
    fullStep: ['Show it on the LCD', 'Print the distance on the second row, five times a second.'],
    run: 'Press Start Simulation, select the sensor and change the distance.', serial: true,
    see: 'The LCD shows the distance in cm. Move your hand and the number changes.',
    how: ['<b>Trig</b> starts a sound too high for us to hear.', '<b>Echo</b> stays HIGH until the sound comes back.', '<b>pulseIn()</b> measures how long that takes.', 'A <b>function</b> gives a name to a group of lines, so you can use them again.'],
    fix: ['Always 0: check Trig on pin 12 and Echo on pin 11.', 'Numbers jump: hold a flat object straight in front. Soft cloth swallows the sound.', LCD_FIX],
    safe: ['Check VCC and GND before you power the sensor.', RAILS, UNPLUG],
    challenge: ['Show the distance in metres.', 'Turn on the L light when something is closer than 10 cm.', 'Take 5 readings and show the average.'],
    quiz: ['Which pin starts the ping?', 'Why do we divide by 2?', 'What does pulseIn() measure?'],
  },

  c16: {
    number: 16, module: 'Module 3', title: 'Servo Motor', project: 'Knob-controlled arm',
    headline: 'Move to an angle', lead: 'Turn a knob and a motor arm follows.',
    example: 'A robot arm, a car park barrier, the steering of a toy car. Each one must stop at the right angle.',
    goals: ['Move a servo to an angle', 'Use the Servo library', 'Change a knob reading into an angle', 'Wire a three-wire motor'],
    blocks: [['power'], ['pot', { col: 13, pin: 'A0' }], ['servo', { pin: 9 }]],
    picture: { chain: [step('Knob', 'input'), step('Arduino Uno', 'works out the angle', 'dark'), step('Servo', 'moves', 'warm')], labels: ['A0', 'pin 9'] },
    know: [
      [{ chain: [step('0°', ''), step('90°', 'middle'), step('180°', '', 'warm')] }, 'A servo turns between 0 and 180 degrees.'],
      [{ chain: [step('brown', 'GND', 'dark'), step('red', '5V', 'warm'), step('orange', 'signal')], plain: true }, 'The colour of each wire tells its job.'],
    ],
    path: ['From knob to arm', { chain: [step('Turn', ''), step('0 to 1023', ''), step('0 to 180', '', 'dark'), step('Arm moves', '', 'warm')] }],
    flow: { flow: [step('setup()', 'attach pin 9', 'dark'), step('Read', 'the knob'), step('Map', 'to 0–180'), step('Move', 'the servo', 'warm'), step('Wait', '15 ms', 'grey')], back: 1, note: LOOP },
    first: `#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9);
}

void loop() {
  servo.write(0);
  delay(1000);
  servo.write(90);
  delay(1000);
}`,
    firstStep: ['Test the servo', 'Move it to 0 degrees, then 90 degrees, again and again.'],
    code: `// The servo arm follows the knob

#include <Servo.h>

Servo servo;
int potPin = A0;

void setup() {
  servo.attach(9); // orange wire on pin 9
}

void loop() {
  int value = analogRead(potPin); // 0 to 1023
  int angle = map(value, 0, 1023, 0, 180); // 0 to 180 degrees
  servo.write(angle);
  delay(15); // time to move
}`,
    fullStep: ['Follow the knob', 'Change 0–1023 into 0–180 and send it to the servo.'],
    run: 'Press Start Simulation and turn the knob.',
    see: 'The arm turns as you turn the knob, and stays where you leave it.',
    how: ['A servo has a motor, gears and a sensor that knows its angle.', '<b>servo.attach(9)</b> tells the library which pin to use.', '<b>servo.write(90)</b> moves the arm to 90 degrees.'],
    fix: ['Servo shakes or the Arduino restarts: it needs more power. Use a separate 5V supply and join the grounds.', 'Does not move: check the orange wire on pin 9.', 'Moves the wrong way: swap 0 and 180 in map().'],
    safe: ['Do not turn the arm by hand while it has power.', 'Keep fingers and hair away from the arm.', UNPLUG],
    challenge: ['Use only 45 to 135 degrees.', 'Sweep slowly from 0 to 180 and back.', 'Replace the knob with a button that opens and closes a gate.'],
    quiz: ['What is the largest angle here?', 'Which wire carries the signal?', 'What does servo.write(90) do?'],
  },

  c17: {
    number: 17, module: 'Module 3', title: 'Stepper Motor', project: 'Quarter turns',
    headline: 'One step at a time', lead: 'A motor that turns an exact amount on each press.',
    example: 'A 3D printer moves its head to exactly the right place. It counts small steps.',
    goals: ['Explain what a step is', 'Use the Stepper library', 'Turn an exact amount', 'Start a movement with a button'],
    blocks: [['power'], ['button', { col: 8, pin: 12 }], ['stepper']],
    picture: { chain: [step('Button', 'input'), step('Arduino Uno', 'counts steps', 'dark'), step('Driver + motor', 'turns', 'warm')], labels: ['pin 12', 'pins 8 to 11'] },
    know: [
      [{ chain: [step('2048 steps', 'full turn', 'dark'), step('512 steps', 'quarter', 'warm')], plain: true }, 'This motor needs 2048 small steps for one turn.'],
      [{ chain: [step('Arduino', 'small current'), step('Driver', '', 'dark'), step('Motor', 'big current', 'warm')] }, 'The driver board gives the motor the current it needs.'],
    ],
    path: ['From press to turn', { chain: [step('Press', ''), step('512 steps', '', 'dark'), step('Driver', ''), step('Quarter turn', '', 'warm')] }],
    flow: { flow: [step('setup()', 'set the speed', 'dark'), step('Pressed?', 'pin 12'), step('512 steps', 'quarter turn', 'warm')], back: 1, note: LOOP },
    first: `#include <Stepper.h>

Stepper motor(2048, 8, 10, 9, 11);

void setup() {
  motor.setSpeed(10);
}

void loop() {
  motor.step(2048);
  delay(1000);
}`,
    firstStep: ['Test the motor', 'Turn once, wait a second and turn again. Note the pin order: 8, 10, 9, 11.'],
    code: `// Each press turns the motor a quarter turn

#include <Stepper.h>

int stepsPerTurn = 2048;
Stepper motor(stepsPerTurn, 8, 10, 9, 11); // IN1, IN3, IN2, IN4
int buttonPin = 12;

void setup() {
  pinMode(buttonPin, INPUT);
  motor.setSpeed(10); // turns per minute
}

void loop() {
  if (digitalRead(buttonPin) == HIGH) {
    motor.step(stepsPerTurn / 4); // a quarter turn
  }
}`,
    fullStep: ['Turn on each press', 'A quarter turn is 2048 ÷ 4 = 512 steps.'],
    run: 'Press Start Simulation, then press the button.',
    see: 'Each press turns the motor a quarter turn. Four presses make a full turn.',
    how: ['Four coils inside the motor are switched on in order. Each change is one step.', '<b>setSpeed(10)</b> means 10 turns per minute.', '<b>step(512)</b> waits until the turn is finished.'],
    fix: ['Motor hums but does not turn: use the pin order 8, 10, 9, 11.', 'Very weak: check the + and – wires of the driver.', 'Button does nothing: check S goes to pin 12.'],
    safe: ['The motor can get warm. Do not leave it on for long.', 'Never connect a motor straight to an Arduino pin.', UNPLUG],
    challenge: ['Turn half a turn instead.', 'Turn the other way with a minus number.', 'Make a seconds hand: one small move every second.'],
    quiz: ['How many steps make one turn?', 'Why do we need a driver board?', 'How many steps make half a turn?'],
  },

  c18: {
    number: 18, module: 'Module 3', title: 'Project: Smart Dustbin', project: 'Smart dustbin',
    headline: 'Open without touching', lead: 'A project with a lid that opens when your hand comes near.',
    example: 'In a hospital, you do not want to touch the dustbin. It sees your hand and opens its lid.',
    goals: ['Join a sensor and a motor', 'Act on a distance', 'Keep the lid open long enough', 'Build a model that works'],
    blocks: [['power'], ['ultrasonic', { col: 10, pin: [12, 11] }], ['servo', { pin: 9 }]],
    picture: { chain: [step('Ultrasonic', 'sees a hand'), step('Arduino Uno', 'decides', 'dark'), step('Servo', 'moves the lid', 'warm')], labels: ['pins 12, 11', 'pin 9'] },
    know: [
      [{ chain: [step('near', 'under 20 cm', 'warm'), step('far', '20 cm or more', 'grey')], plain: true }, 'The distance decides if the lid opens.'],
      [{ bar: [['hand', 1, '#e8b30c'], ['open 3 s', 3, '#22a06b'], ['shut', 1, '#8a949b']] }, 'The lid stays open for at least 3 seconds.'],
    ],
    path: ['Plan of the system', { chain: [step('Hand', ''), step('Distance', ''), step('Under 20?', '', 'dark'), step('Lid opens', '', 'warm')] }],
    flow: { flow: [step('setup()', 'lid closed', 'dark'), step('Measure', 'distance'), step('Near?', 'under 20 cm'), step('Open', '3 seconds', 'warm'), step('Close', 'if far', 'grey')], back: 1, note: LOOP },
    first: DISTANCE_TEST, firstStep: ['Test the sensor', 'Print the distance. Move your hand and check that the number makes sense.'],
    code: `// Smart dustbin: the lid opens when a hand is near

#include <Servo.h>

Servo lid;
int trigPin = 12;
int echoPin = 11;
int closedAngle = 0;
int openAngle = 90;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  lid.attach(9);
  lid.write(closedAngle);
}

void loop() {
  float distance = readDistance();

  if (distance > 0 && distance < 20) { // a hand is near
    lid.write(openAngle);
    delay(3000); // time to throw
  } else {
    lid.write(closedAngle);
  }
  delay(100);
}

${READ_DISTANCE}`,
    fullStep: ['Move the lid', 'Closer than 20 cm: open for 3 seconds. Otherwise: close.'],
    run: 'Press Start Simulation, then set the distance below 20 cm.', serial: true,
    see: 'Hold your hand closer than 20 cm and the lid opens. Take it away and the lid closes after 3 seconds.',
    how: ['The sensor is the input and the servo is the output.', '<b>&amp;&amp;</b> means “and”: both conditions must be true.', 'A reading of 0 means no echo, so the program ignores it.'],
    fix: ['Test the distance first, then the servo.', 'Lid opens by itself: point the sensor away from walls.', 'Arduino restarts: give the servo its own 5V supply and join the grounds.'],
    safe: ['Keep fingers away from the moving lid.', RAILS, UNPLUG],
    challenge: ['Change how near the hand must be.', 'Close the lid slowly.', 'Add a buzzer that beeps before the lid closes.'],
    quiz: ['Which part is the input?', 'What does && mean?', 'How long does the lid stay open?'],
  },

  // ================================================================ Module 4: real-world monitoring

  c19: {
    number: 19, module: 'Module 4', title: 'Soil Moisture', project: 'Thirsty plant alarm',
    headline: 'Listen to a plant', lead: 'Find out when a plant needs water.',
    example: 'A farmer wants to water only when the soil is dry. A sensor in the ground can tell them.',
    goals: ['Read a soil sensor', 'Calibrate with dry and wet readings', 'Show moisture in percent', 'Make the sensor last longer'],
    blocks: [['power'], ['soil', { pin: 'A0' }], ['buzzer', { col: 20, pin: 8 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Soil sensor', 'in the pot'), step('Arduino Uno', 'changes to %', 'dark'), step('LCD + buzzer', 'tell you', 'warm')], labels: ['A0', 'A4, A5, 8'] },
    know: [
      [{ chain: [step('Dry', 'high number', 'warm'), step('Wet', 'low number')], plain: true }, 'Water lets more current through, so the number goes down.'],
      [{ chain: [step('power on', 'pin 7', 'warm'), step('read', 'A0'), step('power off', 'pin 7', 'grey')] }, 'Power only while reading, or the sensor rusts quickly.'],
    ],
    path: ['From soil to message', { chain: [step('Soil', ''), step('Reading', ''), step('Percent', '', 'dark'), step('Water me!', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start the LCD', 'dark'), step('Read', 'the soil'), step('Show %', 'on the LCD', 'warm'), step('Dry?', 'warn and beep'), step('Wait', '2 seconds', 'grey')], back: 1, note: LOOP },
    first: `int powerPin = 7;
int soilPin = A0;

void setup() {
  pinMode(powerPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(powerPin, HIGH);
  delay(10);
  Serial.println(analogRead(soilPin));
  digitalWrite(powerPin, LOW);
  delay(1000);
}`,
    firstStep: ['Find your two numbers', 'Write down the reading in dry air and the reading in water. This is called calibrating.'],
    code: `// Plant alarm: soil moisture in percent

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int powerPin = 7; // powers the sensor
int soilPin = A0;
int buzzerPin = 8;
int dry = 1023; // your reading in dry air
int wet = 260; // your reading in water

void setup() {
  pinMode(powerPin, OUTPUT);
  lcd.init();
  lcd.backlight();
}

void loop() {
  digitalWrite(powerPin, HIGH); // power only while reading
  delay(10);
  int value = analogRead(soilPin);
  digitalWrite(powerPin, LOW);

  int moisture = map(value, dry, wet, 0, 100);
  moisture = constrain(moisture, 0, 100); // stay between 0 and 100

  lcd.clear();
  lcd.print("Moisture: ");
  lcd.print(moisture);
  lcd.print("%");
  lcd.setCursor(0, 1);
  if (moisture < 30) {
    lcd.print("Water me!");
    tone(buzzerPin, 880, 200);
  } else {
    lcd.print("I am happy");
  }
  delay(2000);
}`,
    fullStep: ['Show the moisture', 'Put your two numbers in dry and wet. Below 30 % the plant asks for water.'],
    run: 'Press Start Simulation, select the soil sensor and change the moisture.', serial: true,
    see: 'The LCD shows the moisture in percent. Below 30 % it says “Water me!” and beeps.',
    how: ['<b>Calibrating</b> means finding the numbers of your own sensor.', '<b>map()</b> turns dry to wet into 0 to 100.', '<b>constrain()</b> keeps a number inside two limits.'],
    fix: ['Below 0 or above 100 without constrain(): measure dry and wet again.', 'Always 0 %: check the wire from VCC to pin 7.', LCD_FIX],
    safe: ['Push only the metal legs into the soil. Keep the electronics dry.', 'Unplug the USB cable before you water the plant.', RAILS],
    challenge: ['Change the limit for a cactus.', 'Show a third message when the soil is too wet.', 'Beep only once, until the plant has been watered.'],
    quiz: ['Is the number high or low in dry soil?', 'What does calibrating mean?', 'Why do we switch the sensor off?'],
  },

  c20: {
    number: 20, module: 'Module 4', title: 'Water Level', project: 'Tank level display',
    headline: 'Watch the water', lead: 'Draw the level of a tank as a bar on the LCD.',
    example: 'A water tank on the roof fills up and spills over. An alarm could have saved the water.',
    goals: ['Read a water level sensor', 'Design your own LCD character', 'Draw a bar with a for loop', 'Sound an alarm when full'],
    blocks: [['power'], ['water', { pin: 'A0' }], ['buzzer', { col: 20, pin: 8 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Water sensor', 'in the tank'), step('Arduino Uno', 'works out the bar', 'dark'), step('LCD + buzzer', 'show and warn', 'warm')], labels: ['A0', 'A4, A5, 8'] },
    know: [
      [{ chain: [step('empty', '0 blocks', 'grey'), step('half', '8 blocks'), step('full', '16 blocks', 'warm')], plain: true }, 'The row has 16 places, so a full tank is 16 blocks.'],
      [{ cells: [['', '1'], ['', '1'], ['', '1'], ['', '1'], ['', '1']], name: 'one line of a character: 5 dots' }, 'Each character has 8 lines of 5 dots. 1 is on and 0 is off.'],
    ],
    path: ['From water to bar', { chain: [step('Water', ''), step('0 to 700', ''), step('0 to 16', '', 'dark'), step('Bar', '', 'warm')] }],
    flow: { flow: [step('setup()', 'make the block', 'dark'), step('Read', 'the level'), step('Draw', '16 places', 'warm'), step('Full?', 'beep'), step('Wait', '0.5 s', 'grey')], back: 1, note: LOOP },
    first: `int waterPin = A0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  Serial.println(analogRead(waterPin));
  delay(500);
}`,
    firstStep: ['Read the level', 'Print the reading with the sensor dry, and then in the water up to its mark.'],
    code: `// Tank level: a bar on the LCD and an alarm when full

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int waterPin = A0;
int buzzerPin = 8;
int full = 700; // your reading in deep water

byte block[8] = {
  0b11111, 0b11111, 0b11111, 0b11111,
  0b11111, 0b11111, 0b11111, 0b11111
};

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.createChar(1, block); // our own character, number 1
}

void loop() {
  int value = analogRead(waterPin);
  int bars = constrain(map(value, 0, full, 0, 16), 0, 16);

  lcd.setCursor(0, 0);
  lcd.print("Water level:");
  lcd.setCursor(0, 1);
  for (int i = 0; i < 16; i++) {
    if (i < bars) {
      lcd.write(1); // a full block
    } else {
      lcd.print(" "); // an empty place
    }
  }

  if (bars > 13) {
    tone(buzzerPin, 1500, 200); // nearly full
  }
  delay(500);
}`,
    fullStep: ['Draw the bar', 'Make a block character, then draw one block for each part of the tank that is full.'],
    run: 'Press Start Simulation, select the water sensor and raise the level.', serial: true,
    see: 'The bar grows as the water rises. When the tank is nearly full, the buzzer beeps.',
    how: ['Water joins the metal lines on the sensor. More water gives a higher number.', '<b>createChar()</b> stores a character you drew yourself.', 'The <b>for</b> loop fills 16 places, one by one.'],
    fix: ['Bar never reaches the end: change <b>full</b> to your own highest reading.', 'Bar stays empty: check S goes to A0.', LCD_FIX],
    safe: ['Keep the top of the sensor, the Arduino and the cable dry.', 'Dry your hands before you touch the USB cable.', RAILS],
    challenge: ['Change when the alarm starts.', 'Show “Empty” when there is no water.', 'Draw a water drop character.'],
    quiz: ['How many places does one LCD row have?', 'What does createChar() do?', 'When does the buzzer beep?'],
  },

  c21: {
    number: 21, module: 'Module 4', title: 'Project: Plant Station', project: 'Plant station',
    headline: 'Care for a plant', lead: 'A project that watches soil, air and light, and runs on a battery.',
    example: 'A greenhouse checks the soil, the air and the light all day. You can build a small one for your window.',
    goals: ['Join three sensors', 'Show several pages on one LCD', 'Split a program into functions', 'Run without a computer'],
    blocks: [['power'], ['dht', { col: 7, pin: 12 }], ['buzzer', { col: 20, pin: 8 }], ['soil', { pin: 'A0' }], ['ldr', { pin: 'A1', at: [4, 8] }], ['lcd'], ['battery']], libraries: ['LiquidCrystal I2C', 'DHT sensor library'],
    picture: { chain: [step('3 sensors', 'inputs'), step('Arduino Uno', 'on battery', 'dark'), step('LCD + buzzer', 'outputs', 'warm')], labels: ['A0, A1, 12', 'A4, A5, 8'] },
    know: [
      [{ chain: [step('soil', '2 s'), step('air', '2 s'), step('light', '2 s')] }, 'The LCD shows one page after another.'],
      [{ chain: [step('9V battery', '', 'warm'), step('Vin', ''), step('5V', 'for parts', 'dark')] }, 'Vin makes a safe 5V from the battery.'],
    ],
    path: ['Plan of the system', { chain: [step('Soil, air, light', ''), step('Arduino', '', 'dark'), step('3 pages', '', 'warm'), step('Alarm if dry', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start all', 'dark'), step('Soil', 'page 1'), step('Air', 'page 2'), step('Light', 'page 3'), step('Dry?', 'beep', 'warm')], back: 1, note: LOOP },
    first: `#include <DHT.h>

DHT dht(12, DHT11);

void setup() {
  pinMode(7, OUTPUT);
  digitalWrite(7, HIGH);
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  Serial.println(analogRead(A0));
  Serial.println(analogRead(A1));
  Serial.println(dht.readTemperature());
  delay(2000);
}`,
    firstStep: ['Test the sensors', 'Print all three readings: soil, light and temperature.'],
    code: `// Plant station: soil, air and light, one page at a time

#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

DHT dht(12, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);
int soilPower = 7;
int soilPin = A0;
int ldrPin = A1;
int buzzerPin = 8;

void setup() {
  pinMode(soilPower, OUTPUT);
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {
  int soil = readSoil();
  showPage("Soil moisture", soil, "%");
  showPage("Temperature", dht.readTemperature(), "C");
  showPage("Light", map(analogRead(ldrPin), 1023, 0, 0, 100), "%");

  if (soil < 30) {
    tone(buzzerPin, 880, 300); // the plant is thirsty
  }
}

// Powers the sensor, reads it and returns 0 to 100 %
int readSoil() {
  digitalWrite(soilPower, HIGH);
  delay(10);
  int value = analogRead(soilPin);
  digitalWrite(soilPower, LOW);
  return constrain(map(value, 1023, 260, 0, 100), 0, 100);
}

// Shows one reading for 2 seconds
void showPage(const char* name, int value, const char* unit) {
  lcd.clear();
  lcd.print(name);
  lcd.setCursor(0, 1);
  lcd.print(value);
  lcd.print(" ");
  lcd.print(unit);
  delay(2000);
}`,
    fullStep: ['The whole station', 'Two functions do the work: readSoil() reads, showPage() shows one page for 2 seconds.'],
    run: 'Press Start Simulation and watch the pages change. Then make the soil dry.', serial: true,
    see: 'The LCD shows soil, temperature and light, 2 seconds each. If the soil is dry, the buzzer beeps.',
    how: ['A <b>function</b> can take values in and give one back.', 'One function shows all three pages, so you write that code once.', 'The battery goes to <b>Vin</b>, so it works without a computer.'],
    fix: ['Test each sensor alone before you join them.', 'Dim LCD or restarts: the battery is weak.', LCD_FIX],
    safe: ['Connect 9V only to Vin, never to 5V or another pin.', 'Never let the two ends of the battery touch each other.', 'Keep water away from the electronics.'],
    challenge: ['Show the humidity too.', 'Show “Too dark” when the light is low.', 'Change pages with a button instead of waiting.'],
    quiz: ['How many sensors are there?', 'Where does the battery + go?', 'What does showPage() do?'],
  },

  // ================================================================ Bonus projects

  c22: {
    number: 22, module: 'Bonus project', title: 'Electronic Dice', project: 'Electronic dice',
    headline: 'Roll the dice', lead: 'Press the button and get a number from 1 to 6.',
    example: 'Board games on a phone roll dice without any dice. A program picks a number nobody can guess.',
    goals: ['Make a random number', 'Show a rolling effect', 'Use a for loop for animation', 'Use randomSeed()'],
    blocks: [['power'], ['button', { col: 8, pin: 12 }], ['buzzer', { col: 20, pin: 8 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Button', 'roll'), step('Arduino Uno', 'picks a number', 'dark'), step('LCD + buzzer', 'show it', 'warm')], labels: ['pin 12', 'A4, A5, 8'] },
    know: [
      [{ cells: [['', '1'], ['', '2'], ['', '3'], ['', '4'], ['', '5–6']], name: 'random(1, 7)' }, 'The last number is never used: random(1, 7) gives 1 to 6.'],
      [{ chain: [step('empty pin', 'noise'), step('seed', '', 'dark'), step('new order', '', 'warm')] }, 'Noise on an empty pin makes each game different.'],
    ],
    path: ['From press to number', { chain: [step('Press', ''), step('10 fast numbers', '', 'dark'), step('Last one stays', ''), step('Beep', '', 'warm')] }],
    flow: { flow: [step('setup()', 'mix the numbers', 'dark'), step('Pressed?', 'pin 12'), step('Roll', '10 times'), step('Show', 'the last one', 'warm')], back: 1, note: LOOP },
    first: `void setup() {
  Serial.begin(9600);
  randomSeed(analogRead(A0));
}

void loop() {
  Serial.println(random(1, 7));
  delay(500);
}`,
    firstStep: ['Random numbers', 'Print a new number from 1 to 6 twice a second.'],
    code: `// Electronic dice: press to roll

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int buttonPin = 12;
int buzzerPin = 8;

void setup() {
  pinMode(buttonPin, INPUT);
  randomSeed(analogRead(A0)); // A0 is empty: random noise
  lcd.init();
  lcd.backlight();
  lcd.print("Press to roll");
}

void loop() {
  if (digitalRead(buttonPin) == HIGH) {
    lcd.clear();
    lcd.print("You rolled:");
    for (int i = 0; i < 10; i++) { // 10 quick numbers
      lcd.setCursor(0, 1);
      lcd.print(random(1, 7)); // 1 to 6
      tone(buzzerPin, 600, 20);
      delay(100);
    }
    tone(buzzerPin, 1200, 300); // this one counts
  }
}`,
    fullStep: ['Roll on the LCD', 'Show ten quick numbers. The last one is your roll.'],
    run: 'Press Start Simulation, then press the button.', serial: true,
    see: 'The numbers change quickly with a ticking sound. The last number stays.',
    how: ['<b>random(1, 7)</b> gives a number from 1 to 6.', '<b>randomSeed()</b> starts the numbers at a different place each time.', 'Ten quick numbers look like a rolling dice.'],
    fix: ['Same numbers every time: check that randomSeed() is in setup() and A0 is empty.', 'Button does nothing: check S goes to pin 12.', LCD_FIX],
    safe: [RAILS, 'Keep the buzzer away from your ears.', UNPLUG],
    challenge: ['Make a dice with 20 sides.', 'Roll two dice and show the total.', 'Slow the rolling down before it stops.'],
    quiz: ['What does random(1, 7) give?', 'Why is A0 left empty?', 'How many numbers appear in one roll?'],
  },

  c23: {
    number: 23, module: 'Bonus project', title: 'Melody Box', project: 'Melody box',
    headline: 'Choose a song', lead: 'A music box that plays the next tune on each press.',
    example: 'A doorbell or a greeting card plays a tune. Some let you choose the one you like.',
    goals: ['Keep several tunes in one table', 'Choose the next one with %', 'Show the name of the song', 'Play with a for loop'],
    blocks: [['power'], ['button', { col: 8, pin: 12 }], ['buzzer', { col: 20, pin: 8 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Button', 'next song'), step('Arduino Uno', 'picks the tune', 'dark'), step('Buzzer + LCD', 'play and show', 'warm')], labels: ['pin 12', '8, A4, A5'] },
    know: [
      [{ chain: [step('song 0', ''), step('song 1', ''), step('song 2', '', 'warm')] }, 'After the last song it starts again at 0.'],
      [{ cells: [['[0]', '262'], ['[1]', '262'], ['[2]', '392'], ['[3]', '392'], ['[4]', '440']], name: 'tunes[0]: the notes of song 0' }, 'Each row of the table is one tune.'],
    ],
    path: ['From press to music', { chain: [step('Press', ''), step('Next song', '', 'dark'), step('Name on LCD', ''), step('7 notes', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start the LCD', 'dark'), step('Pressed?', 'pin 12'), step('Show', 'the name'), step('Play', '7 notes', 'warm'), step('Next', 'song', 'grey')], back: 1, note: LOOP },
    first: `int buzzerPin = 8;
int tune[] = {262, 262, 392, 392, 440, 440, 392};

void setup() {
  for (int i = 0; i < 7; i++) {
    tone(buzzerPin, tune[i], 250);
    delay(300);
  }
}

void loop() {

}`,
    firstStep: ['One tune', 'Play the 7 notes of one tune. Turn on Sound in the toolbar to hear it.'],
    code: `// Melody box: each press plays the next tune

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int buttonPin = 12;
int buzzerPin = 8;

int tunes[3][7] = { // 3 tunes, 7 notes each
  {262, 262, 392, 392, 440, 440, 392},
  {330, 330, 349, 392, 392, 349, 330},
  {330, 330, 330, 330, 330, 330, 330}
};
int song = 0;

void setup() {
  pinMode(buttonPin, INPUT);
  lcd.init();
  lcd.backlight();
  lcd.print("Press to play");
}

void loop() {
  if (digitalRead(buttonPin) == HIGH) {
    showName();
    for (int i = 0; i < 7; i++) {
      tone(buzzerPin, tunes[song][i], 250);
      delay(300);
    }
    song = (song + 1) % 3; // 0, 1, 2, then 0 again
  }
}

void showName() {
  lcd.clear();
  if (song == 0) lcd.print("Twinkle Twinkle");
  if (song == 1) lcd.print("Ode to Joy");
  if (song == 2) lcd.print("Jingle Bells");
}`,
    fullStep: ['Three tunes', 'Keep three tunes in a table, and move to the next one after each press.'],
    run: 'Turn on Sound, press Start Simulation, then press the button.',
    see: 'Each press shows the name of a song and plays its first notes. After the third song it starts again.',
    how: ['<b>tunes[3][7]</b> is a table with 3 rows of 7 notes.', '<b>tunes[song][i]</b> is note i of the chosen song.', '<b>%</b> gives what is left after dividing, so 3 becomes 0 again.'],
    fix: ['No sound: check the wire to pin 8, and Sound in the simulator.', 'All notes sound the same: you need a passive buzzer.', LCD_FIX],
    safe: ['Keep the buzzer away from your ears.', RAILS, UNPLUG],
    challenge: ['Change one of the tunes.', 'Give each note its own length.', 'Add a fourth song.'],
    quiz: ['How many tunes are in the table?', 'What is (2 + 1) % 3?', 'Which part shows the name?'],
  },

  c24: {
    number: 24, module: 'Bonus project', title: 'Smart Street Light', project: 'Smart street light',
    headline: 'Save energy at night', lead: 'Off by day, dim at night, bright when someone comes.',
    example: 'Some street lights are dim when the road is empty and bright when somebody passes. That saves a lot of energy.',
    goals: ['Use two sensors to decide', 'Dim an LED to save energy', 'Put one if inside another', 'Keep the light on for a while'],
    blocks: [['power'], ['led', { pin: 9, color: 'white' }], ['ir', { col: 25, pin: 4 }], ['ldr', { pin: 'A0' }]],
    picture: { chain: [step('LDR + IR', 'dark? someone?'), step('Arduino Uno', 'decides', 'dark'), step('White LED', 'street light', 'warm')], labels: ['A0, pin 4', 'pin 9'] },
    know: [
      [{ chain: [step('day', 'off', 'grey'), step('night', 'dim'), step('someone', 'bright', 'warm')], plain: true }, 'The light has three levels.'],
      [{ chain: [step('0', 'off', 'grey'), step('30', 'dim'), step('255', 'bright', 'warm')] }, 'analogWrite() takes a number from 0 to 255.'],
    ],
    path: ['How it decides', { chain: [step('Is it dark?', ''), step('Anyone there?', ''), step('Choose a level', '', 'dark'), step('LED', '', 'warm')] }],
    flow: { flow: [step('setup()', 'runs once', 'dark'), step('Dark?', 'LDR'), step('Someone?', 'IR sensor'), step('Set the light', '0, 30 or 255', 'warm')], back: 1, note: LOOP },
    first: `int ldrPin = A0;
int irPin = 4;

void setup() {
  pinMode(irPin, INPUT);
  Serial.begin(9600);
}

void loop() {
  Serial.println(analogRead(ldrPin));
  Serial.println(digitalRead(irPin));
  delay(500);
}`,
    firstStep: ['Test the sensors', 'Print both. The IR sensor gives 0 when something is in front of it.'],
    code: `// Street light: off by day, dim at night, bright for people

int ldrPin = A0;
int irPin = 4;
int ledPin = 9;
int limit = 500; // above this it is dark

void setup() {
  pinMode(irPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  if (analogRead(ldrPin) > limit) { // night
    if (digitalRead(irPin) == LOW) { // someone is here
      analogWrite(ledPin, 255); // bright
      delay(2000);
    } else {
      analogWrite(ledPin, 30); // dim
    }
  } else { // day
    analogWrite(ledPin, 0); // off
  }
  delay(50);
}`,
    fullStep: ['Three levels', 'First ask if it is dark. Only then ask if someone is there.'],
    run: 'Press Start Simulation, lower the light on the LDR, then click the IR sensor.', serial: true,
    see: 'In the light the LED is off. Cover the LDR and it glows dimly. Put your hand at the IR sensor and it becomes bright.',
    how: ['The second <b>if</b> runs only when the first one is true.', '<b>analogWrite(9, 30)</b> uses much less energy than full brightness.', 'The 2 second wait keeps the light on while someone walks past.'],
    fix: ['Never turns off: choose a new limit from your own readings.', 'Always bright: turn the small screw on the IR sensor.', 'LED light falls on the LDR: move them apart.'],
    safe: ['Do not look straight into a bright LED.', RAILS, UNPLUG],
    challenge: ['Change the dim level.', 'Stay bright for 5 seconds.', 'Fade slowly from bright to dim.'],
    quiz: ['When is the light dim?', 'What does the IR sensor give when someone is there?', 'How does this save energy?'],
  },

  c25: {
    number: 25, module: 'Bonus project', title: 'LCD Stopwatch', project: 'Stopwatch',
    headline: 'Beat the clock', lead: 'Start and stop the time with one button.',
    example: 'A coach times a race. The clock must keep counting while the program also watches the button.',
    goals: ['Measure time with millis()', 'Count without delay()', 'Use one button for start and stop', 'Show tenths of a second'],
    blocks: [['power'], ['button', { col: 14, pin: 12 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Button', 'start / stop'), step('Arduino Uno', 'measures time', 'dark'), step('LCD', 'shows it', 'warm')], labels: ['pin 12', 'A4 and A5'] },
    know: [
      [{ chain: [step('time now', ''), step('– start time', ''), step('= passed', '', 'warm')], plain: true }, 'Take the start time away from the time now.'],
      [{ chain: [step('ready', ''), step('running', '', 'warm'), step('stopped', '', 'grey')] }, 'Each press moves between running and stopped.'],
    ],
    path: ['From press to time', { chain: [step('Press', ''), step('Save millis()', '', 'dark'), step('Subtract', ''), step('LCD', '', 'warm')] }],
    flow: { flow: [step('setup()', 'show 0.0', 'dark'), step('Just pressed?', 'pin 12'), step('Start / stop', 'if yes', 'warm'), step('Running?', 'show the time'), step('Remember', 'the button', 'grey')], back: 1, note: LOOP },
    first: `${LCD_TOP}

void setup() {
${LCD_START}
}

void loop() {
  lcd.setCursor(0, 0);
  lcd.print(millis() / 1000.0, 1);
  lcd.print(" s");
}`,
    firstStep: ['Show the time', 'millis() counts from the moment the board starts. Divide by 1000.0 to get seconds.'],
    code: `// Stopwatch: press to start, press to stop

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int buttonPin = 12;
bool running = false;
unsigned long startTime = 0;
int lastButton = LOW;

void setup() {
  pinMode(buttonPin, INPUT);
  lcd.init();
  lcd.backlight();
  lcd.print("Stopwatch");
  showTime(0);
}

void loop() {
  int button = digitalRead(buttonPin);
  if (button == HIGH && lastButton == LOW) { // just pressed
    running = !running;
    if (running) {
      startTime = millis(); // start from zero
    }
    delay(50); // ignore bounce
  }
  lastButton = button;

  if (running) {
    showTime(millis() - startTime);
  }
}

void showTime(unsigned long ms) {
  lcd.setCursor(0, 1);
  lcd.print(ms / 1000.0, 1); // one decimal place
  lcd.print(" s     ");
}`,
    fullStep: ['Start and stop', 'A press saves the time now. While running, show how much time has passed.'],
    run: 'Press Start Simulation, then press the button to start and again to stop.',
    see: 'The first press starts the time. The second press stops it. The next press starts again from zero.',
    how: ['<b>millis()</b> keeps counting by itself, like a clock on the wall.', '<b>unsigned long</b> holds very large numbers.', 'There is no long delay(), so the button always works at once.'],
    fix: ['Starts and stops at once: the button bounces. Make delay(50) a little longer.', 'Button does nothing: check S goes to pin 12.', LCD_FIX],
    safe: ['Check + and – on the button module before powering it.', RAILS, UNPLUG],
    challenge: ['Show two decimal places.', 'Show minutes and seconds.', 'Remember and show the best time.'],
    quiz: ['What does millis() give?', 'Why do we not use a long delay()?', 'What happens on the second press?'],
  },

  c26: {
    number: 26, module: 'Bonus project', title: 'Air Theremin', project: 'Air theremin',
    headline: 'Play without touching', lead: 'Move your hand in the air to change the note.',
    example: 'A theremin is a real instrument from about 1920. The player moves their hands in the air and never touches it.',
    goals: ['Turn distance into sound', 'Use map() for notes', 'Stop the sound with noTone()', 'Make your own instrument'],
    blocks: [['power'], ['ultrasonic', { col: 10, pin: [12, 11] }], ['buzzer', { col: 23, pin: 8 }]],
    picture: { chain: [step('Your hand', 'distance'), step('Arduino Uno', 'picks the note', 'dark'), step('Buzzer', 'plays it', 'warm')], labels: ['pins 12, 11', 'pin 8'] },
    know: [
      [{ chain: [step('5 cm', 'high note', 'warm'), step('50 cm', 'low note')], plain: true }, 'Near gives a high note and far gives a low note.'],
      [{ waves: [['far: slow', 3], ['near: fast', 6]] }, 'A faster wave sounds higher.'],
    ],
    path: ['From hand to note', { chain: [step('Hand', ''), step('Distance', ''), step('map()', '', 'dark'), step('Note', '', 'warm')] }],
    flow: { flow: [step('setup()', 'set the pins', 'dark'), step('Measure', 'distance'), step('5 to 50 cm?', 'check'), step('Play or stop', 'the note', 'warm'), step('Wait', '50 ms', 'grey')], back: 1, note: LOOP },
    first: DISTANCE_TEST, firstStep: ['Test the sensor', 'Print the distance while you move your hand.'],
    code: `// Air theremin: your hand chooses the note

int trigPin = 12;
int echoPin = 11;
int buzzerPin = 8;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
}

void loop() {
  float distance = readDistance();

  if (distance > 5 && distance < 50) {
    int note = map(distance, 5, 50, 1000, 200); // near = high note
    tone(buzzerPin, note);
  } else {
    noTone(buzzerPin); // no hand: silence
  }
  delay(50);
}

${READ_DISTANCE}`,
    fullStep: ['Play the note', 'Change 5 to 50 cm into 1000 to 200 Hz. Outside that range, be silent.'],
    run: 'Turn on Sound, press Start Simulation and change the distance to less than 50 cm.', serial: true,
    see: 'Move your hand closer and the note goes up. Take it away and the sound stops.',
    how: ['<b>map()</b> can also turn a range around: near becomes high.', '<b>tone()</b> without a time plays until you stop it.', '<b>noTone()</b> stops the sound.'],
    fix: ['No sound: hold a flat hand between 5 and 50 cm.', 'Note jumps: keep your hand flat and steady.', 'Distance is always 0: check Trig on 12 and Echo on 11.'],
    safe: ['Keep the buzzer away from your ears.', RAILS, UNPLUG],
    challenge: ['Use lower notes.', 'Play only real notes from a list.', 'Add a button that turns the sound on and off.'],
    quiz: ['Is the note high or low when your hand is near?', 'What does noTone() do?', 'What happens beyond 50 cm?'],
  },

  c27: {
    number: 27, module: 'Bonus project', title: 'Parking Sensor', project: 'Parking sensor',
    headline: 'Park without a bump', lead: 'Beeps get faster as you come closer to the wall.',
    example: 'When a car goes backwards, it beeps. The closer the wall, the faster the beeps.',
    goals: ['Change the beep speed with distance', 'Use if, else if and else', 'Show a warning on the LCD', 'Plan safe limits'],
    blocks: [['power'], ['ultrasonic', { col: 10, pin: [12, 11] }], ['buzzer', { col: 23, pin: 8 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Ultrasonic', 'distance'), step('Arduino Uno', 'picks the speed', 'dark'), step('Buzzer + LCD', 'warn', 'warm')], labels: ['pins 12, 11', '8, A4, A5'] },
    know: [
      [{ bar: [['STOP', 1, '#e5484d'], ['beeps', 3, '#e8b30c'], ['quiet', 2, '#22a06b']], axis: 'distance →' }, 'Under 10 cm: stop. Up to 100 cm: beeps. Further: quiet.'],
      [{ chain: [step('100 cm', 'slow beeps'), step('10 cm', 'fast beeps', 'warm')] }, 'The pause between beeps gets shorter.'],
    ],
    path: ['From wall to warning', { chain: [step('Wall', ''), step('Distance', ''), step('Pause', '', 'dark'), step('Beep', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start all', 'dark'), step('Measure', 'distance'), step('Show', 'on the LCD', 'warm'), step('Beep', 'if near', 'warm'), step('Pause', 'by distance', 'grey')], back: 1, note: LOOP },
    first: DISTANCE_TEST, firstStep: ['Test the sensor', 'Print the distance while you move a box closer.'],
    code: `// Parking sensor: closer means faster beeps

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int trigPin = 12;
int echoPin = 11;
int buzzerPin = 8;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  lcd.init();
  lcd.backlight();
}

void loop() {
  int distance = readDistance();

  lcd.setCursor(0, 0);
  lcd.print(distance);
  lcd.print(" cm    ");
  lcd.setCursor(0, 1);

  if (distance < 10) { // very near
    lcd.print("STOP!    ");
    tone(buzzerPin, 1500, 100);
    delay(100);
  } else if (distance < 100) { // coming closer
    lcd.print("Slowly   ");
    tone(buzzerPin, 1000, 50);
    delay(distance * 8); // near = short pause
  } else { // far away
    lcd.print("All clear");
    delay(200);
  }
}

${READ_DISTANCE}`,
    fullStep: ['Beep by distance', 'Under 10 cm say STOP. Up to 100 cm, the pause between beeps depends on the distance.'],
    run: 'Press Start Simulation and lower the distance slowly.', serial: true,
    see: 'Far away it is quiet. From 100 cm it beeps, and the beeps get faster. Under 10 cm the LCD says STOP!',
    how: ['<b>else if</b> checks a second condition when the first is not true.', '<b>delay(distance * 8)</b> makes the pause shorter as you come closer.', 'Only one of the three parts runs each time.'],
    fix: ['Says STOP! when nothing is near: 0 means no echo. Check Trig and Echo.', 'Old letters stay on the screen: keep the spaces after the text.', LCD_FIX],
    safe: ['This is a model. Do not trust it in a real car.', RAILS, UNPLUG],
    challenge: ['Change the stop distance.', 'Draw a bar that grows as you come closer.', 'Add an LED that blinks with the beeps.'],
    quiz: ['What happens at 5 cm?', 'Which is faster: beeps at 20 cm or at 80 cm?', 'When does the else part run?'],
  },

  c28: {
    number: 28, module: 'Bonus project', title: 'Servo Gauge', project: 'Temperature gauge',
    headline: 'Point to the temperature', lead: 'A dial with a pointer, like the ones in old cars.',
    example: 'The fuel gauge of a car and an old room thermometer use a pointer. You can read them from far away.',
    goals: ['Show a value with a pointer', 'Turn degrees C into an angle', 'Make and test a paper scale', 'Reuse a sensor you know'],
    blocks: [['power'], ['dht', { col: 14, pin: 12 }], ['servo', { pin: 9 }]], libraries: ['DHT sensor library'],
    picture: { chain: [step('DHT11', 'temperature'), step('Arduino Uno', 'works out the angle', 'dark'), step('Servo', 'pointer', 'warm')], labels: ['pin 12', 'pin 9'] },
    know: [
      [{ chain: [step('0 °C', '180°'), step('25 °C', '90°'), step('50 °C', '0°', 'warm')], plain: true }, 'Each temperature has its own angle.'],
      [{ chain: [step('paper', 'scale'), step('servo', 'in the middle', 'dark'), step('straw', 'pointer', 'warm')] }, 'Make the dial from paper and a straw.'],
    ],
    path: ['From air to pointer', { chain: [step('Air', ''), step('DHT11', ''), step('map()', '', 'dark'), step('Pointer', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start both', 'dark'), step('Read', 'DHT11'), step('Map', 'to an angle'), step('Move', 'the pointer', 'warm'), step('Wait', '2 seconds', 'grey')], back: 1, note: LOOP },
    first: `#include <Servo.h>

Servo pointer;

void setup() {
  pointer.attach(9);
}

void loop() {
  pointer.write(180);
  delay(1000);
  pointer.write(0);
  delay(1000);
}`,
    firstStep: ['Find the two ends', 'Move between 180 and 0 degrees. Mark both ends on your paper scale: 0 °C and 50 °C.'],
    code: `// Temperature gauge: a servo points to the temperature

#include <DHT.h>
#include <Servo.h>

DHT dht(12, DHT11);
Servo pointer;

void setup() {
  dht.begin();
  pointer.attach(9);
}

void loop() {
  float temperature = dht.readTemperature();

  if (!isnan(temperature)) { // only if the reading is good
    int angle = map(temperature, 0, 50, 180, 0);
    pointer.write(angle);
  }
  delay(2000);
}`,
    fullStep: ['Point to the temperature', 'Change 0 to 50 °C into 180 to 0 degrees and move the pointer.'],
    run: 'Press Start Simulation, select the DHT11 and change the temperature.',
    see: 'The pointer moves to the temperature. When it gets warmer, the pointer moves along the scale.',
    how: ['<b>map()</b> turns 0 to 50 °C into 180 to 0 degrees.', 'The range is turned around because the servo counts its angle from right to left.', '<b>!isnan()</b> means “the reading is good”.'],
    fix: ['Pointer goes the wrong way: swap 180 and 0 in map().', 'Never moves: check S on pin 12 and orange on pin 9.', 'Not exactly on the mark: move the paper, not the servo.'],
    safe: ['Do not turn the pointer by hand while it has power.', 'Use scissors with care.', UNPLUG],
    challenge: ['Draw colours for cold, good and hot.', 'Show humidity instead.', 'Use the light sensor and make a light gauge.'],
    quiz: ['Which angle is 25 °C?', 'What does !isnan() mean?', 'Why is a pointer easy to read?'],
  },

  c29: {
    number: 29, module: 'Bonus project', title: 'Ultrasonic Radar', project: 'Ultrasonic radar',
    headline: 'Look around', lead: 'A sensor that turns and tells you what is where.',
    example: 'A ship’s radar turns round and round to find other ships. Ours uses sound instead of radio waves.',
    goals: ['Scan with a servo', 'Join an angle and a distance', 'Count down with a for loop', 'Reuse code in a function'],
    blocks: [['power'], ['ultrasonic', { col: 10, pin: [12, 11] }], ['servo', { pin: 9 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Ultrasonic', 'on the servo'), step('Arduino Uno', 'scans', 'dark'), step('LCD', 'angle and cm', 'warm')], labels: ['pins 12, 11', 'A4 and A5'] },
    know: [
      [{ chain: [step('15°', ''), step('90°', ''), step('165°', '', 'warm')] }, 'The servo moves in small steps and measures at each one.'],
      [{ chain: [step('angle', 'where', 'dark'), step('distance', 'how far', 'warm')], plain: true }, 'You need both to know where something is.'],
    ],
    path: ['One measurement', { chain: [step('Turn', ''), step('Wait', ''), step('Measure', '', 'dark'), step('Show', '', 'warm')] }],
    flow: { flow: [step('setup()', 'start all', 'dark'), step('Scan', '15° to 165°', 'warm'), step('Scan back', '165° to 15°', 'warm')], back: 1, note: LOOP },
    first: DISTANCE_TEST, firstStep: ['Test the sensor', 'Print the distance before you fix the sensor to the servo.'],
    code: `// Ultrasonic radar: shows angle and distance

#include <Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

Servo servo;
LiquidCrystal_I2C lcd(0x27, 16, 2);
int trigPin = 12;
int echoPin = 11;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  servo.attach(9);
  lcd.init();
  lcd.backlight();
}

void loop() {
  for (int angle = 15; angle <= 165; angle += 5) {
    scan(angle); // left to right
  }
  for (int angle = 165; angle >= 15; angle -= 5) {
    scan(angle); // and back
  }
}

// Turns to one angle, measures and shows the result
void scan(int angle) {
  servo.write(angle);
  delay(100); // let the servo arrive
  int distance = readDistance();

  lcd.setCursor(0, 0);
  lcd.print("Angle: ");
  lcd.print(angle);
  lcd.print("   ");
  lcd.setCursor(0, 1);
  lcd.print("Dist:  ");
  lcd.print(distance);
  lcd.print(" cm   ");
}

${READ_DISTANCE}`,
    fullStep: ['Scan', 'One loop turns one way, the next turns back. scan() measures at each angle.'],
    run: 'Press Start Simulation and watch the angle and distance change.', serial: true,
    see: 'The servo turns from side to side. The LCD shows the angle and the distance at each step.',
    how: ['<b>angle += 5</b> adds 5 each time and <b>angle -= 5</b> takes 5 away.', '<b>scan(angle)</b> does the same job for every angle.', 'On a real model, fix the sensor on top of the servo. In the simulator they stay side by side.'],
    fix: ['Wires pull the sensor: use long, loose wires.', 'Distance is wrong while moving: make delay(100) longer.', 'Arduino restarts: give the servo its own 5V supply and join the grounds.'],
    safe: ['Keep fingers away from the turning sensor.', RAILS, UNPLUG],
    challenge: ['Scan faster.', 'Show a warning when something is closer than 20 cm.', 'Remember the angle of the nearest object.'],
    quiz: ['What does angle += 5 do?', 'Why do we wait after moving?', 'Which two numbers tell you where something is?'],
  },

  c30: {
    number: 30, module: 'Bonus project', title: 'Combination Lock', project: 'Combination lock',
    headline: 'Keep it locked', lead: 'Turn the knob, press the button, and only the right code opens.',
    example: 'A bicycle lock or a safe opens only with the right numbers in the right order.',
    goals: ['Choose a digit with a knob', 'Keep a secret code in an array', 'Compare one digit at a time', 'Open a lock with a servo'],
    blocks: [['power'], ['pot', { col: 7, pin: 'A0' }], ['button', { col: 15, pin: 12 }], ['servo', { pin: 9 }], ['lcd']], libraries: ['LiquidCrystal I2C'],
    picture: { chain: [step('Knob + button', 'enter digits'), step('Arduino Uno', 'checks the code', 'dark'), step('Servo + LCD', 'open and tell', 'warm')], labels: ['A0, pin 12', '9, A4, A5'] },
    know: [
      [{ cells: [['[0]', '3'], ['[1]', '7'], ['[2]', '1']], name: 'secret' }, 'The secret code is a list of three digits.'],
      [{ chain: [step('turn', 'choose'), step('press', 'enter', 'dark'), step('3 times', '', 'warm')] }, 'Do this for each digit.'],
    ],
    path: ['From digits to open', { chain: [step('3 digits', ''), step('Compare', '', 'dark'), step('All right?', ''), step('Open 3 s', '', 'warm')] }],
    flow: { flow: [step('setup()', 'lock it', 'dark'), step('Show', 'the digit'), step('Pressed?', 'check it'), step('3 digits?', 'all done'), step('Open', 'or “Wrong”', 'warm')], back: 1, note: LOOP },
    first: `int potPin = A0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  int digit = map(analogRead(potPin), 0, 1023, 0, 9);
  Serial.println(digit);
  delay(200);
}`,
    firstStep: ['Choose a digit', 'Change the knob reading into a digit from 0 to 9 and print it.'],
    code: `// Combination lock: the code is 3, 7, 1

#include <Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

Servo lock;
LiquidCrystal_I2C lcd(0x27, 16, 2);
int potPin = A0;
int buttonPin = 12;

int secret[] = {3, 7, 1};
int place = 0; // which digit we are at
bool correct = true; // all digits right so far?

void setup() {
  pinMode(buttonPin, INPUT);
  lock.attach(9);
  lock.write(0); // locked
  lcd.init();
  lcd.backlight();
}

void loop() {
  int digit = map(analogRead(potPin), 0, 1023, 0, 9);
  lcd.setCursor(0, 0);
  lcd.print("Enter the code");
  lcd.setCursor(place * 2, 1);
  lcd.print(digit);

  if (digitalRead(buttonPin) == HIGH) {
    if (digit != secret[place]) correct = false;
    place++;
    delay(400); // one press, one digit
  }
  if (place == 3) finish();
}

void finish() {
  lcd.clear();
  if (correct) {
    lcd.print("Open!");
    lock.write(90);
    delay(3000);
    lock.write(0); // lock again
  } else {
    lcd.print("Wrong code");
    delay(1500);
  }
  lcd.clear();
  place = 0;
  correct = true;
}`,
    fullStep: ['Check the code', 'Each press checks one digit. After three digits, open or say “Wrong code”.'],
    run: 'Press Start Simulation. Turn the knob to 3 and press, then 7 and 1.', serial: true,
    see: 'With 3, 7, 1 the LCD says “Open!” and the servo turns for 3 seconds. Any other code gives “Wrong code”.',
    how: ['<b>secret[place]</b> is the digit it expects now.', '<b>!=</b> means “is not equal to”.', 'It does not tell you which digit was wrong. That makes the code harder to guess.'],
    fix: ['Two digits from one press: make delay(400) longer.', 'Digit jumps: turn the knob slowly and wait.', LCD_FIX],
    safe: ['Do not use it to lock real valuables.', 'Keep fingers away from the moving servo.', UNPLUG],
    challenge: ['Choose your own code.', 'Use a code with four digits.', 'Lock for 10 seconds after three wrong codes.'],
    quiz: ['What is secret[1] here?', 'What does != mean?', 'When does finish() run?'],
  },

  c31: {
    number: 31, module: 'Bonus project', title: 'Door Alarm', project: 'Door alarm',
    headline: 'Guard the door', lead: 'Turn on the alarm. If the door opens, the siren starts.',
    example: 'A shop turns on its alarm at night. If a door opens, a siren sounds until somebody switches it off.',
    goals: ['Turn a system on and off', 'Detect an open door', 'Make a siren', 'Plan the states of a system'],
    blocks: [['power'], ['ir', { col: 4, pin: 12 }], ['button', { col: 14, pin: 11 }], ['buzzer', { col: 23, pin: 8 }]],
    picture: { chain: [step('IR + button', 'door, on / off'), step('Arduino Uno', 'watches', 'dark'), step('Buzzer', 'siren', 'warm')], labels: ['pins 12, 11', 'pin 8'] },
    know: [
      [{ chain: [step('off', '', 'grey'), step('on', 'watching'), step('siren', '', 'warm')] }, 'The alarm is always in one of these three states.'],
      [{ chain: [step('door shut', 'LOW'), step('door open', 'HIGH', 'warm')], plain: true }, 'A shut door is in front of the sensor. An open one is not.'],
    ],
    path: ['From door to siren', { chain: [step('Door opens', ''), step('OUT goes HIGH', ''), step('Alarm on?', '', 'dark'), step('Siren', '', 'warm')] }],
    flow: { flow: [step('setup()', 'alarm off', 'dark'), step('Button?', 'on / off'), step('Door open?', 'IR sensor'), step('Siren', 'two notes', 'warm')], back: 1, note: LOOP },
    first: `int irPin = 12;

void setup() {
  pinMode(irPin, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, digitalRead(irPin));
}`,
    firstStep: ['Test the door', 'The light marked L is on when nothing is in front of the sensor: the door is open.'],
    code: `// Door alarm: the button turns it on or off

int irPin = 12; // LOW = door is shut
int buttonPin = 11;
int buzzerPin = 8;
bool alarmOn = false; // is the alarm switched on?
bool siren = false; // has the door been opened?

void setup() {
  pinMode(irPin, INPUT);
  pinMode(buttonPin, INPUT);
  pinMode(LED_BUILTIN, OUTPUT); // shows that the alarm is on
}

void loop() {
  if (digitalRead(buttonPin) == HIGH) {
    alarmOn = !alarmOn; // on or off
    siren = false;
    noTone(buzzerPin);
    digitalWrite(LED_BUILTIN, alarmOn);
    delay(400); // one press, one change
  }

  if (alarmOn && digitalRead(irPin) == HIGH) {
    siren = true; // the door was opened
  }

  if (siren) { // two notes, like a siren
    tone(buzzerPin, 800);
    delay(150);
    tone(buzzerPin, 1200);
    delay(150);
  }
}`,
    fullStep: ['The whole alarm', 'The button turns the alarm on and off. Once the siren starts, only the button stops it.'],
    run: 'Click the IR sensor to shut the door. Press Start Simulation, press the button, then click the IR sensor again.',
    see: 'Press the button and the light marked L turns on. Open the door and the siren starts. It stops only when you press the button, so hold it for a moment.',
    how: ['<b>alarmOn</b> and <b>siren</b> remember the state of the system.', '<b>&amp;&amp;</b> means both must be true: the alarm is on and the door is open.', 'Shutting the door again does not stop the siren.'],
    fix: ['Siren starts at once: shut the door before you turn the alarm on.', 'Sensor does not see the door: stick white paper on it.', 'Button seems slow during the siren: hold it for half a second.'],
    safe: ['Keep the buzzer away from your ears.', RAILS, UNPLUG],
    challenge: ['Change the sound of the siren.', 'Give yourself 5 seconds to leave the room.', 'Stop the siren by itself after one minute.'],
    quiz: ['What does HIGH from the IR sensor mean here?', 'How do you stop the siren?', 'Which two things must be true to start it?'],
  },
};
