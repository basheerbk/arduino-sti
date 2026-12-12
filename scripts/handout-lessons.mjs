// What each printed handout says. make-handout.mjs lays it out.
// Module 1 is written here; every other lesson comes from src/course/more-lessons.js.
// Text may use <b>. Diagrams are described as data and drawn by make-handout.mjs:
//   { chain: [[title, sub, tone]], labels: [..] }   blocks joined by arrows
//   { flow: [[title, sub, tone]], back: i, note }   program steps, looping back to step i
//   { bar: [[label, size, colour]], axis }          a timeline
//   { cells: [[top, bottom]], name }                a row of boxes (an array)
//   { waves: [[label, cycles]] }                    square waves
//   'breadboard' | 'led'                            fixed drawings
// Tones: 'dark' | 'warm' | 'soft' | 'grey'.

import { MORE } from '../src/course/more-lessons.js';
import { cards, handSteps } from '../src/course/blocks.js';

const LOOP = 'loop(): go back and do it again, forever';
const SAFE_WIRES = 'Unplug the USB cable while you change wires.';

const MODULE_1 = {
  c02: {
    number: 2,
    name: 'LED and Breadboard',
    headline: 'Make a light blink',
    lead: 'Build your first circuit on a breadboard and control it with code.',
    example: 'A phone charger, a vehicle indicator, a Wi-Fi router. Something inside each one decides when the light is on. In this lesson, you write that decision.',
    goals: ['Find the digital pins on an Arduino Uno', 'Build an LED circuit on a breadboard', 'Explain what HIGH and LOW mean', 'Change how fast the LED blinks'],
    parts: [['uno', 'Arduino Uno + USB cable'], ['breadboard', 'Breadboard'], ['led:red', 'Red LED'], ['resistor:330', '330 Ω resistor'], ['wires:led', '3 jumper wires']],
    picture: { chain: [['Computer', 'your code', 'soft'], ['Arduino Uno', 'runs the code', 'dark'], ['LED', 'gives light', 'warm']], labels: ['USB cable', 'pin 13: on / off'] },
    know: [
      ['breadboard', 'Parts plugged into the same column of 5 are connected.'],
      ['led', 'An LED works one way only.'],
    ],
    steps: ['Keep the Arduino unplugged while you build.', 'Put the LED’s <b>long leg in f18</b> and its short leg in f17.', 'Put the 330 Ω resistor from <b>g11 to g17</b>.', 'Run a black wire from <b>j11</b> to the blue (−) rail.', 'Run a black wire from <b>GND</b> on the Arduino to the same rail.', 'Run a wire from <b>pin 13</b> to <b>j18</b>.'],
    path: ['Where the current goes', { chain: [['Pin 13', '', 'soft'], ['LED', '', 'warm'], ['330 Ω resistor', '', 'soft'], ['GND', '', 'dark']] }],
    flow: { flow: [['setup()', 'runs once', 'dark'], ['LED on', 'HIGH', 'warm'], ['Wait', '1 second', 'soft'], ['LED off', 'LOW', 'grey'], ['Wait', '1 second', 'soft']], back: 1, note: LOOP },
    see: 'The LED is on for 1 second and off for 1 second, again and again. The small <b>L</b> light on the Arduino blinks with it.',
    how: ['<b>HIGH</b> puts 5 V on the pin. <b>LOW</b> puts 0 V.', '<b>setup()</b> runs once. <b>loop()</b> repeats for as long as the board has power.', '<b>delay(1000)</b> waits 1000 milliseconds, which is 1 second.', 'The resistor limits the current so the LED is not damaged.'],
    fix: ['Is the LED the right way round?', 'Are the legs and wires in the right columns?', 'Is GND connected to the (−) rail?', 'Does the code use the same pin as your wire?'],
    safe: ['Always use a resistor with the LED.', SAFE_WIRES, 'Never connect an LED straight to a battery.'],
    challenge: ['Make the LED blink faster.', 'Two short blinks, then a pause.', 'Add a second LED that takes turns with the first.'],
    quiz: ['Which LED leg goes towards the pin?', 'Why do we use a resistor?', 'What does delay(500) do?'],
  },

  c03: {
    number: 3,
    name: 'Traffic Light',
    headline: 'Control the traffic',
    lead: 'Three LEDs that take turns, like a signal at a road crossing.',
    example: 'A traffic light tells drivers to go, get ready or stop. Nobody is pressing a switch: a program changes the colours in a fixed order.',
    goals: ['Use a separate pin for each LED', 'Explain that code runs from top to bottom', 'Decide how long each light stays on', 'Share one ground between parts'],
    parts: [['uno', 'Arduino Uno + USB cable'], ['breadboard', 'Breadboard'], ['leds', '3 LEDs'], ['resistor:220', '3 × 220 Ω'], ['wires', '7 jumper wires']],
    picture: { chain: [['Computer', 'your code', 'soft'], ['Arduino Uno', 'keeps the order', 'dark'], ['3 LEDs', 'green, yellow, red', 'warm']], labels: ['USB cable', 'pins 10, 9, 8'] },
    know: [
      [{ bar: [['Green 3 s', 3, '#22a06b'], ['1 s', 1, '#e8b30c'], ['Red 3 s', 3, '#e5484d']] }, 'One full round takes 7 seconds.'],
      [{ chain: [['3 LEDs', '', 'warm'], ['one GND', '', 'dark']] }, 'All three lights share one ground rail.'],
    ],
    steps: ['Keep the Arduino unplugged while you build.', '<b>Green:</b> LED in f3 (long leg) and f2, resistor g2 to g8, black wire j8 to (−), <b>pin 10</b> to j3.', '<b>Yellow:</b> LED in f10 and f9, resistor g9 to g15, black wire j15 to (−), <b>pin 9</b> to j10.', '<b>Red:</b> LED in f17 and f16, resistor g16 to g22, black wire j22 to (−), <b>pin 8</b> to j17.', 'Run a black wire from <b>GND</b> to the (−) rail.'],
    path: ['One path for each light', { chain: [['Pin 10, 9 or 8', '', 'soft'], ['LED', '', 'warm'], ['220 Ω resistor', '', 'soft'], ['GND', '', 'dark']] }],
    flow: { flow: [['setup()', 'runs once', 'dark'], ['Green', '3 seconds', 'soft'], ['Yellow', '1 second', 'warm'], ['Red', '3 seconds', 'grey']], back: 1, note: LOOP },
    see: 'The lights show green, then yellow, then red, and start again.',
    how: ['Each output pin is switched on and off on its own.', '<b>loop()</b> runs from top to bottom, so the order of your lines is the order of the lights.', '<b>delay()</b> decides how long a light stays on.'],
    fix: ['One light stays off: check its LED direction and its pin.', 'All lights stay off: check the wire from GND to the rail.', 'Wrong order: check which colour is on which pin.'],
    safe: ['Give every LED its own resistor.', SAFE_WIRES, 'Keep bare legs from touching each other.'],
    challenge: ['Make red stay on longer.', 'Show red and yellow together before green.', 'Blink yellow three times before red.'],
    quiz: ['How many pins do the lights use?', 'What decides how long a light stays on?', 'What happens after the last line of loop()?'],
  },

  c04: {
    number: 4,
    name: 'LED Chaser',
    headline: 'Make the light run',
    lead: 'Five LEDs in a row, lit one after another with a list and a loop.',
    example: 'Shop signs and festival decorations have lights that seem to run along a line. No bulb moves: each one switches on just after the one before.',
    goals: ['Store pin numbers in an array', 'Use a for loop to repeat lines', 'Count from 0 in a list', 'Change the speed of a pattern'],
    parts: [['uno', 'Arduino Uno + USB cable'], ['breadboard', 'Breadboard'], ['led:red', '5 red LEDs'], ['resistor:220', '5 × 220 Ω'], ['wires', '11 jumper wires']],
    picture: { chain: [['Computer', 'your code', 'soft'], ['Arduino Uno', 'runs the loop', 'dark'], ['5 LEDs', 'one at a time', 'warm']], labels: ['USB cable', 'pins 2 to 6'] },
    know: [
      [{ cells: [['[0]', '2'], ['[1]', '3'], ['[2]', '4'], ['[3]', '5'], ['[4]', '6']] }, 'ledPins holds five pin numbers. Counting starts at 0.'],
      [{ chain: [['i = 0', '', 'soft'], ['i = 1', '', 'soft'], ['… i = 4', '', 'soft']] }, 'A for loop runs the same lines with a new i each time.'],
    ],
    steps: ['Keep the Arduino unplugged while you build.', '<b>LED 1:</b> long leg f6, short leg f5, resistor g5 to g11, j11 to (−), <b>pin 6</b> to j6.', '<b>LED 2:</b> long leg f10, short leg f9, resistor h9 to h15, j15 to (−), <b>pin 5</b> to j10.', '<b>LED 3:</b> long leg f14, short leg f13, resistor g13 to g19, j19 to (−), <b>pin 4</b> to j14.', '<b>LED 4:</b> long leg f18, short leg f17, resistor h17 to h23, j23 to (−), <b>pin 3</b> to j18.', '<b>LED 5:</b> long leg f22, short leg f21, resistor g21 to g27, j27 to (−), <b>pin 2</b> to j22.', 'Run a black wire from <b>GND</b> to the (−) rail.'],
    path: ['One path for each LED', { chain: [['Pin 2 to 6', '', 'soft'], ['LED', '', 'warm'], ['220 Ω resistor', '', 'soft'], ['GND', '', 'dark']] }],
    flow: { flow: [['setup()', 'all outputs', 'dark'], ['LED i on', 'HIGH', 'warm'], ['Wait', '150 ms', 'soft'], ['LED i off', 'LOW', 'grey'], ['Next i', '0 to 4', 'soft']], back: 1, note: LOOP },
    see: 'One light at a time moves along the row, then starts again.',
    how: ['An <b>array</b> holds many values under one name.', '<b>ledPins[0]</b> is the first value.', 'A <b>for</b> loop saves writing the same lines five times.'],
    fix: ['One LED never lights: its wires are probably one column off.', 'All stay off: check the wire from GND to the rail.', 'Wrong order: check which pin goes to which LED.'],
    safe: ['Give every LED its own resistor.', SAFE_WIRES, 'Check each LED’s long leg before you run it.'],
    challenge: ['Make the light run faster.', 'Run it back the other way too.', 'Light two LEDs that move together.'],
    quiz: ['What is ledPins[0] here?', 'How many times does the for loop run?', 'Why do we use an array?'],
  },

  c05: {
    number: 5,
    name: 'Push Button',
    headline: 'Listen to a button',
    lead: 'Your first input: press once for on, press again for off.',
    example: 'Doorbells, lift buttons, remote controls. A machine waits for you, notices the press and then does something.',
    goals: ['Tell an input from an output', 'Read a button with digitalRead()', 'Act once for each press', 'Remember on or off with a bool'],
    parts: [['uno', 'Arduino Uno + USB cable'], ['breadboard', 'Breadboard'], ['button', 'Button module'], ['led:red', 'Red LED'], ['resistor:220', '220 Ω resistor'], ['wires', '7 jumper wires']],
    picture: { chain: [['Button', 'input', 'soft'], ['Arduino Uno', 'decides', 'dark'], ['LED', 'output', 'warm']], labels: ['pin 2: pressed?', 'pin 8: on / off'] },
    know: [
      [{ chain: [['+', '5V', 'warm'], ['−', 'GND', 'dark'], ['S', 'pin 2', 'soft']], labels: ['', ''], plain: true }, 'The button module has three legs. S is HIGH while pressed.'],
      [{ waves: [['one press: LOW to HIGH', 1]] }, 'Act at the moment it changes, so one press counts once.'],
    ],
    steps: ['Keep the Arduino unplugged while you build.', 'LED in <b>f18</b> (long leg) and f17, resistor g11 to g17.', 'Black wire j11 to (−), GND to the same rail, <b>pin 8</b> to j18.', 'Plug in the button module: <b>S in f26</b>, + in f27, − in f28.', 'Run a wire from <b>5V</b> to the (+) rail.', 'j27 to (+), j28 to (−), and j26 to <b>pin 2</b>.'],
    path: ['From press to light', { chain: [['Press', '', 'soft'], ['Pin 2 reads HIGH', '', 'soft'], ['Code flips ledOn', '', 'dark'], ['LED changes', '', 'warm']] }],
    flow: { flow: [['setup()', 'runs once', 'dark'], ['Read', 'pin 2', 'soft'], ['Just pressed?', 'LOW → HIGH', 'soft'], ['Flip', 'if yes', 'warm'], ['Remember', 'last reading', 'grey']], back: 1, note: LOOP },
    see: 'The first press turns the LED on. The next press turns it off.',
    how: ['An LED is an <b>output</b>. A button is an <b>input</b>.', '<b>digitalRead()</b> gives HIGH or LOW.', 'A <b>bool</b> holds true or false, here: is the LED on?'],
    fix: ['Nothing happens: check 5V reaches the (+) rail.', 'Check S goes to pin 2.', 'LED never lights: check its direction and the wire to pin 8.'],
    safe: ['Check + and − on the module before powering it.', 'Never join the 5V rail to the ground rail.', SAFE_WIRES],
    challenge: ['LED on only while the button is held.', 'Blink 3 times on each press.', 'Count the presses and print the count.'],
    quiz: ['Is the button an input or an output?', 'What does digitalRead() give while it is pressed?', 'Why do we remember the last reading?'],
  },

  c06: {
    number: 6,
    name: 'Passive Buzzer',
    headline: 'Play a tune',
    lead: 'Make notes with a buzzer and put them together into a song.',
    example: 'Microwaves, alarms, washing machines. Many things at home beep to tell you something. Some play a whole tune.',
    goals: ['Play a note with tone()', 'Explain how frequency changes pitch', 'Keep a tune in arrays', 'Write your own short tune'],
    parts: [['uno', 'Arduino Uno + USB cable'], ['buzzer', 'Passive buzzer'], ['wires:2', '2 jumper wires']],
    picture: { chain: [['Computer', 'your code', 'soft'], ['Arduino Uno', 'sends the notes', 'dark'], ['Buzzer', 'makes sound', 'warm']], labels: ['USB cable', 'pin 8'] },
    know: [
      [{ waves: [['262 Hz: low note', 3], ['440 Hz: high note', 5]] }, 'The faster the pin switches, the higher the note.'],
      [{ chain: [['pin', '8', 'soft'], ['note', '262', 'warm'], ['time', '500 ms', 'soft']], plain: true }, 'tone(8, 262, 500) plays one note for half a second.'],
    ],
    steps: ['Keep the Arduino unplugged while you build.', 'Connect one buzzer leg to <b>GND</b>.', 'Connect the other leg to <b>pin 8</b>.', 'Play one note first: <b>tone(8, 262, 500);</b>', 'Then type the whole tune.'],
    path: ['How the sound is made', { chain: [['Pin 8 switches fast', '', 'soft'], ['Buzzer shakes', '', 'warm'], ['You hear a note', '', 'dark']] }],
    flow: { flow: [['setup()', 'nothing to do', 'dark'], ['Play', 'note i', 'warm'], ['Wait', 'note + gap', 'soft'], ['Repeat', 'for 14 notes', 'soft'], ['Pause', '1 second', 'grey']], back: 1, note: LOOP },
    see: 'The buzzer plays <i>Twinkle, Twinkle, Little Star</i>, pauses and repeats.',
    how: ['A higher frequency gives a higher note. It is measured in hertz (<b>Hz</b>).', '<b>tone(pin, frequency, time)</b> plays one note.', 'One array holds the notes and another how long each one lasts.'],
    fix: ['No sound: check the pin number and both connections.', 'Every note sounds the same: check you have a passive buzzer.', 'In the simulator, turn Sound on.'],
    safe: ['Keep the buzzer away from your ears.', 'Use a passive buzzer: an active one cannot play different notes.', SAFE_WIRES],
    challenge: ['Change one note.', 'Play the tune faster.', 'Write your own tune.'],
    quiz: ['Which gives a higher note, 262 or 440?', 'What is the unit of frequency?', 'Why do we add a short gap after each note?'],
  },

  c07: {
    number: 7,
    name: 'Pedestrian Crossing',
    headline: 'Cross the road safely',
    lead: 'A project that joins lights, a button and a buzzer into one system.',
    example: 'At a crossing, a person presses a button. The cars get yellow, then red, and a beep says it is safe to walk.',
    goals: ['List the inputs and outputs of a system', 'Plan the order of events before coding', 'Test one part at a time', 'Use if to wait for a press'],
    parts: [['uno', 'Arduino Uno + USB cable'], ['breadboard', 'Breadboard'], ['leds', '3 LEDs'], ['resistor:220', '3 × 220 Ω'], ['button', 'Button module'], ['buzzer', 'Buzzer'], ['wires', '13 wires']],
    picture: { chain: [['Button', 'input', 'soft'], ['Arduino Uno', 'decides', 'dark'], ['Lights + buzzer', 'outputs', 'warm']], labels: ['pin 3', 'pins 10, 9, 8, 2'] },
    know: [
      [{ bar: [['Green', 2, '#22a06b'], ['Yellow 2 s', 2, '#e8b30c'], ['Red + beeps 5 s', 4, '#e5484d']] }, 'What happens after the button is pressed.'],
      [{ chain: [['1', 'lights', 'soft'], ['2', 'button', 'soft'], ['3', 'buzzer', 'soft']] }, 'Build and test in this order.'],
    ],
    steps: ['Keep the Arduino unplugged while you build.', 'Build the traffic light from Lesson 3.', 'Plug in the button module: <b>S in f25</b>, + in f26, − in f27.', 'Run 5V to the (+) rail, j26 to (+), j27 to (−), and j25 to <b>pin 3</b>.', 'Connect one buzzer leg to the (−) rail and the other to <b>pin 2</b>.'],
    path: ['Plan of the system', { chain: [['Person presses', '', 'soft'], ['Arduino', '', 'dark'], ['Cars stop', '', 'warm'], ['Beeps: walk', '', 'warm']] }],
    flow: { flow: [['Green', 'cars go', 'soft'], ['Pressed?', 'pin 3', 'soft'], ['Yellow', '2 seconds', 'warm'], ['Red + beep', '10 times', 'grey'], ['Green', 'again', 'soft']], back: 1, note: 'loop(): keep checking the button, forever' },
    see: 'The light stays green until the button is pressed. It turns yellow, then red with beeps, then green again.',
    how: ['A system takes <b>inputs</b>, decides, and controls <b>outputs</b>.', '<b>if</b> runs its lines only when the condition is true.', '<b>for</b> repeats the beep ten times.'],
    fix: ['Test the lights first, then the button, then the buzzer.', 'Button does nothing: check 5V and the wire to pin 3.', 'No beeps: check the wire to pin 2.'],
    safe: ['Never join the 5V rail to the ground rail.', 'Add one part at a time and test it.', SAFE_WIRES],
    challenge: ['Give people more time to cross.', 'Flash yellow before going back to green.', 'Add red and green lights for the people walking.'],
    quiz: ['Which part is the input?', 'Which parts are the outputs?', 'When should the buzzer beep?'],
  },
};

/** A lesson of more-lessons.js in the shape used above. */
const fromSpec = (l) => ({
  ...l,
  name: l.title.replace(/^Project: /, ''),
  parts: cards(l),
  steps: l.handSteps ?? ['Keep the Arduino unplugged while you build.', ...handSteps(l)],
});

export const HANDOUTS = {
  ...MODULE_1,
  ...Object.fromEntries(Object.entries(MORE).map(([id, l]) => [id, fromSpec(l)])),
};
