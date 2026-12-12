// Which pictures each class's slides use. The words come from the handout text (module-1.js,
// more-lessons.js); decks.js puts the two together. Names are explained in slide-pictures.js.
// In a list of names, " ~ " separates one picture from the next.
//   cover   the title slide
//   seen    [picture, label] of things that work the same way, and `point`, the line below them
//   big     "The big picture", one for each block
//   know    two [slide title, pictures]: a list for the blocks of the handout's diagram,
//           or a function that draws one large figure
//   path    one for each block of the handout's path
//   screen  what the LCD shows when it works
//   try     the three challenges        ask   the three questions
//   build   Module 1 and class 1: the part or wire (circuit-spots.js) each step's number sits on
import * as fig from './slide-figures.js';
import { MODULE_1 } from './module-1.js';
import { MORE } from './more-lessons.js';

/** The handout's own diagram `i` of "Two things to know", drawn large. */
const from = (id, i, draw) => () => draw((MODULE_1[id] ?? MORE[id]).know[i][0]);

export const PLANS = {
  c01: {
    cover: 'uno', flow: 'lit:yellow',
    seen: [['washer', 'A washing machine'], ['toyCar', 'A toy car'], ['lift', 'A lift']],
    point: 'Each one has a small computer inside that <b>follows a program</b>. Today you write one.',
    big: 'you ~ laptop ~ uno',
    know: [['Every program has two parts', 'code:void setup() ~ code:void loop()'], ['A pin has two states', 'lit:yellow ~ led:yellow']],
    path: 'code:delay(1000); ~ check ~ usb ~ lit:yellow',
    spots: [[0.1, 0.29], [0.66, 0.11], [0.4, 0.2], [0.6, 0.86]],
    steps: ['<b>USB socket</b>: brings your program and the power', '<b>Digital pins 0 to 13</b>: switch parts on and off, or read them', 'The small light marked <b>L</b>: joined to pin 13', '<b>5V and GND</b>: power for the parts you add later'],
    foot: 'Put the board on a dry table, not on metal.',
    try: 'pat:10101010 ~ pat:11101110 ~ pat:1010100000', ask: 'code:setup()|loop() ~ clock ~ usb',
  },

  c03: {
    cover: 'trafficLight:g',
    seen: [['trafficLight:r', 'A road crossing'], ['railSignal', 'A railway crossing'], ['walkSign', 'A walking signal']],
    point: 'Nobody presses a switch. <b>A program changes the lights in a fixed order.</b>',
    big: 'laptop ~ uno ~ leds',
    know: [['One full round', from('c03', 0, fig.timeline)], ['All lights share one ground', 'leds ~ ground']],
    path: 'uno ~ lit:green ~ resistor ~ ground', flow: 'trafficLight:g',
    build: ['led2', 'led4', 'led6', 'w7'],
    try: 'pat:ggyrrrrr ~ trafficLight:ry ~ pat:gggy0y0yrrr', ask: 'leds ~ code:delay(3000); ~ code:void loop()',
  },

  c04: {
    cover: 'stringLights',
    seen: [['shopSign', 'A shop sign'], ['stringLights', 'Festival lights'], ['arrowSign', 'A road works sign']],
    point: 'No bulb moves. <b>Each one switches on just after the one before.</b>',
    big: 'laptop ~ uno ~ led & lit & led',
    know: [['A list of pins', from('c04', 0, fig.cells)], ['The for loop counts for you', 'num:0|pin 2 ~ num:1|pin 3 ~ num:4|pin 6']],
    path: 'uno ~ lit ~ resistor ~ ground', flow: 'led & lit & led',
    build: ['led2', 'led4', 'led6', 'led8', 'led10', 'w11'],
    try: 'pat:10000|01000|00100|00010|00001 ~ pat:100000001|010000010|001000100|000101000|000010000 ~ pat:1000|1100|0110|0011|0001', ask: 'code:ledPins[0] ~ code:i < count ~ code:{2, 3, 4, 5, 6}',
  },

  c05: {
    cover: 'button', flow: 'button & lit',
    seen: [['doorbell', 'A doorbell'], ['lift', 'A lift button'], ['remote', 'A remote control']],
    point: 'A machine <b>waits for you</b>, notices the press and then does something.',
    big: 'button ~ uno ~ lit',
    know: [['The button has three legs', fig.buttonLegs], ['One press counts once', () => fig.pulse({ during: 'button held down', mark: 'act here, once' })]],
    path: 'press ~ num:HIGH|pin 2 ~ code:!ledOn ~ lit',
    build: ['led2', 'w2', 'buttonModule4', 'w7', 'w6'],
    try: 'press & lit ~ pat:101010000 ~ num:7|presses', ask: 'button ~ code:digitalRead(2) ~ code:lastButton',
  },

  c06: {
    cover: 'note', flow: 'buzzer & note',
    seen: [['microwave', 'A microwave'], ['alarmClock', 'An alarm clock'], ['washer', 'A washing machine']],
    point: 'Many things at home beep to tell you something. <b>Some play a whole tune.</b>',
    big: 'laptop ~ uno ~ buzzer & note',
    know: [['Faster means higher', from('c06', 0, fig.waves)], ['tone() needs three things', 'uno ~ note ~ clock']],
    path: 'uno ~ buzzer ~ beep', build: ['w1', 'w2'], steps: ['Connect one buzzer leg to <b>GND</b>.', 'Connect the other leg to <b>pin 8</b>.'],
    try: 'note:high ~ note & clock ~ note:low & note:high', ask: 'num:262 & num:440 ~ num:?|frequency ~ note & wait',
  },

  c07: {
    cover: 'walkSign', flow: 'trafficLight:g',
    seen: [['press', 'You press a button'], ['trafficLight:r', 'The cars stop'], ['crossing', 'A beep: safe to walk']],
    point: 'A crossing is <b>one system</b>: lights, a button and a sound that work together.',
    big: 'button ~ uno ~ leds & buzzer',
    know: [['After the button is pressed', from('c07', 0, fig.timeline)], ['Build and test in this order', 'leds ~ button ~ buzzer']],
    path: 'press ~ uno ~ trafficLight:r ~ walkSign',
    build: ['led4', 'buttonModule8', 'w11', 'buzzer9'],
    try: 'clock ~ pat:rrry0y0yggg ~ walkSign', ask: 'button ~ leds & buzzer ~ beep',
  },

  // ---- Module 2 ----
  c08: {
    cover: 'pot', flow: 'knob:0',
    seen: [['fan', 'The speed of a fan'], ['speaker', 'The volume of a speaker'], ['deskLamp', 'A lamp you can dim']],
    point: 'You turn it a little and it changes a little. <b>A button cannot do that.</b>',
    big: 'pot ~ uno ~ lit',
    know: [['The knob gives a number', 'knob:-135 ~ knob:0 ~ knob:135'], ['map() changes the range', () => fig.ranges(['0', '1023', 'knob'], ['0', '255', 'light'])]],
    path: 'knob:60 ~ num:1023 ~ num:255 ~ lit',
    try: 'knob:-135 & lit ~ knob:60 & ledLit ~ lit:red & led:green', ask: 'code:analogRead(A0) ~ code:map() ~ code:analogWrite(9, ..)',
  },

  c09: {
    cover: 'moon', flow: 'ldr',
    seen: [['lamp', 'A night lamp'], ['streetLight', 'A street light'], ['phone:sun', 'A phone screen']],
    point: 'They switch by themselves, because <b>a light sensor is inside</b>.',
    big: 'ldr ~ uno ~ lit',
    know: [['Dark gives a high number', 'sun ~ moon'], ['Choose a limit', () => fig.limit({ name: 'reading', value: '500', above: 'dark: LED on', below: 'bright: LED off' })]],
    path: 'moon ~ num:800 ~ code:light > limit ~ lit',
    try: 'code:int limit = 600; ~ led & lit ~ num:450 & num:550', ask: 'moon ~ num:500|limit ~ code:else',
  },

  c10: {
    cover: 'clap', flow: 'sound',
    seen: [['lamp', 'A lamp you clap at'], ['robotToy', 'A toy that hears you'], ['phone:mic', 'A phone that listens']],
    point: 'A <b>microphone</b> hears a loud sound, and the program flips a switch.',
    big: 'sound ~ uno ~ lit',
    know: [['A clap is a short signal', () => fig.pulse({ during: 'one clap', mark: 'flip the LED here' })], ['Each clap flips the light', 'led ~ clap ~ lit']],
    path: 'clap ~ num:HIGH|pin 2 ~ code:!ledOn ~ lit',
    try: 'code:delay(500); ~ pat:101010000 ~ clap & clap', ask: 'sound ~ code:!ledOn ~ code:delay(300);',
  },

  c11: {
    cover: 'lcd:Hello, Arduino!|Seconds: 5', flow: 'lcd:Hello, Arduino!|Seconds: 5',
    seen: [['ticketMachine', 'A ticket machine'], ['microwave', 'A microwave'], ['petrolPump', 'A petrol pump']],
    point: 'They show <b>a few words or numbers</b> on a small screen. Now you can too.',
    big: 'laptop ~ uno ~ lcd:Hello, Arduino!|',
    know: [['Only four wires', 'wire:black ~ wire:red ~ wire:blue ~ wire:yellow'], ['Every letter has a place', () => fig.lcdGrid(['Hello, Arduino!', ''], [0, 1])]],
    path: 'code:lcd.print() ~ wire:blue & wire:yellow ~ lcdPart ~ lcd:Hello|',
    screen: ['Hello, Arduino!', 'Seconds: 12'],
    try: 'lcd:My name is|Asha ~ lcd:|     Hello ~ lcd:     Hello >>>|', ask: 'lcdPart ~ wire:blue & wire:yellow ~ code:setCursor(0, 1)',
  },

  c12: {
    cover: 'phone:weather', flow: 'dht',
    seen: [['ac', 'An air conditioner'], ['phone:weather', 'A weather app'], ['fridge', 'A fridge']],
    point: 'Each one knows how warm it is, because <b>it starts with a sensor</b>.',
    big: 'dht ~ uno ~ lcd:Temp: 25 C|Humidity: 60 %',
    know: [['One sensor, two readings', 'thermometer ~ drops'], ['Give it time to measure', from('c12', 1, fig.timeline)]],
    path: 'thermometer ~ dht ~ uno ~ lcd:Temp: 25 C|',
    screen: ['Temp: 25 C', 'Humidity: 60 %'],
    try: 'lcd:Temp: 77 F| ~ hot & lit:yellow ~ lcd:Now: 25 C|Highest: 31 C', ask: 'dht ~ wait ~ code:isnan(...)',
  },

  c13: {
    cover: 'house', flow: 'lcd:Temp:  25 C|Light: 59 %',
    seen: [['museum', 'A museum'], ['hospital', 'A hospital'], ['greenhouse', 'A greenhouse']],
    point: 'They watch their rooms all day. <b>An alarm sounds when something is wrong.</b>',
    big: 'dht & ldr ~ uno ~ lcdPart & buzzer',
    know: [['Build and test in this order', 'dht ~ ldr ~ lcdPart ~ buzzer'], ['When does the alarm sound?', 'quiet ~ beep']],
    path: 'dht & ldr ~ uno ~ lcd:Temp:  31 C|Light: 59 % ~ beep',
    screen: ['Temp:  25 C', 'Light: 59 %'],
    try: 'code:int hot = 28; ~ lcd:Humidity: 60 %| ~ beep & hot', ask: 'dht & ldr ~ lcdPart & buzzer ~ hot',
  },

  // ---- Module 3 ----
  c14: {
    cover: 'ir', flow: 'ir',
    seen: [['shop', 'Visitors in a shop'], ['conveyor', 'Boxes in a factory'], ['bus', 'People on a bus']],
    point: 'Nobody has to write anything down. <b>A sensor counts.</b>',
    big: 'ir ~ uno ~ lcdPart & buzzer',
    know: [['How it sees an object', 'object ~ nothing'], ['Count only the change', () => fig.pulse({ up: false, during: 'object in front', mark: 'count here, once' })]],
    path: 'object ~ num:LOW|pin 12 ~ code:count++ ~ lcd:Count: 8|',
    screen: ['Count: 8', ''],
    try: 'beep ~ lcd:Count: 10|Full ~ ir & ir', ask: 'object ~ code:count++ ~ code:last = now;',
  },

  c15: {
    cover: 'ultrasonic', flow: 'ping',
    seen: [['bat', 'A bat in the dark'], ['carWall', 'A car that parks'], ['ship', 'A ship above the sea floor']],
    point: 'They send out a sound and <b>listen for the echo</b>.',
    big: 'ultrasonic ~ uno ~ lcd:Distance:|24.5 cm',
    know: [['The sound goes there and back', fig.echo], ['Turn time into distance', 'clock ~ num:× 0.0343 ~ num:÷ 2']],
    path: 'ping ~ echo ~ code:time * 0.0343 / 2 ~ lcd:Distance:|24.5 cm',
    screen: ['Distance:', '24.5 cm'],
    try: 'lcd:Distance:|0.24 m ~ hand & lit:yellow ~ num:5×|then average', ask: 'ultrasonic ~ num:÷ 2 ~ code:pulseIn()',
  },

  c16: {
    cover: 'servo', flow: 'arm:130',
    seen: [['robotArm', 'A robot arm'], ['barrier', 'A car park barrier'], ['toyCar', 'The steering of a toy car']],
    point: 'Each one must <b>stop at the right angle</b>.',
    big: 'pot ~ uno ~ servo',
    know: [['A servo moves to an angle', () => fig.angles([[0, '0°'], [90, '90°', true], [180, '180°']], { right: true })], ['What each wire does', 'wire:brown ~ wire:red ~ wire:orange']],
    path: 'knob:45 ~ num:682 ~ num:120° ~ arm:120',
    try: 'arm:45 & arm:135 ~ arm:170 & arm:10 ~ button & barrier', ask: 'arm:180 ~ wire:brown & wire:red & wire:orange ~ code:servo.write(90)',
  },

  c17: {
    cover: 'stepper', flow: 'motor:4',
    seen: [['printer3d', 'A 3D printer'], ['clock', 'The hands of a clock'], ['printer', 'A printer that moves paper']],
    point: 'They move to exactly the right place by <b>counting small steps</b>.',
    big: 'button ~ uno ~ stepper',
    know: [['One turn is many small steps', 'motor:1 ~ motor:4'], ['Why we need a driver', 'uno ~ driver ~ motor:1']],
    path: 'press ~ num:512|steps ~ driver ~ motor:4',
    try: 'motor:2 ~ code:step(-512) ~ clock', ask: 'motor:1 ~ driver ~ motor:2',
  },

  c18: {
    cover: 'bin:open', flow: 'binHand',
    seen: [['bin:open', 'A hospital dustbin'], ['tap', 'A tap in a washroom'], ['slidingDoor', 'A door that opens for you']],
    point: 'You <b>never touch it</b>. It sees you and opens.',
    big: 'ultrasonic ~ uno ~ servo',
    know: [['How near is near?', 'binHand ~ bin'], ['The lid waits for you', from('c18', 1, fig.timeline)]],
    path: 'hand ~ ping ~ code:distance < 20 ~ bin:open',
    try: 'code:distance < 30 ~ arm:60 & arm:30 ~ beep & bin', ask: 'ultrasonic ~ code:a && b ~ clock & bin:open',
  },

  // ---- Module 4 ----
  c19: {
    cover: 'plant:dry', flow: 'plant',
    seen: [['field', 'A field'], ['plant', 'A plant at home'], ['sprinkler', 'A garden sprinkler']],
    point: 'Water <b>only when the soil is dry</b>. A sensor in the ground can tell you.',
    big: 'soil ~ uno ~ lcdPart & buzzer',
    know: [['Dry soil gives a high number', 'drySoil ~ wetSoil'], ['Power it only while reading', 'on ~ num:A0 ~ off']],
    path: 'soil ~ num:800 ~ num:29 % ~ lcd:Moisture: 29%|Water me!',
    screen: ['Moisture: 22%', 'Water me!'],
    try: 'code:moisture < 10 ~ lcd:Moisture: 95%|Too wet! ~ beep & quiet', ask: 'drySoil ~ num:dry & num:wet ~ off',
  },

  c20: {
    cover: 'tank:75', flow: 'tank:60',
    seen: [['tank:95', 'A water tank'], ['washer', 'A washing machine'], ['aquarium', 'A fish tank']],
    point: 'Without a sensor, a tank spills over. <b>An alarm could save the water.</b>',
    big: 'water ~ uno ~ lcdPart & buzzer',
    know: [['One block for each part', 'tank:4 ~ tank:50 ~ tank:100'], ['Draw your own character', () => fig.dots(Array(8).fill('11111'))]],
    path: 'water ~ num:350 ~ num:8 ~ lcd:Water level:|########',
    screen: ['Water level:', '###########'],
    try: 'code:bars > 10 ~ lcd:Water level:|Empty ~ drops', ask: 'lcdPart ~ code:createChar() ~ tank:95 & beep',
  },

  c21: {
    cover: 'greenhouse', flow: 'plant',
    seen: [['greenhouse', 'A greenhouse'], ['field', 'A farm'], ['plant', 'Your window']],
    point: 'Check <b>soil, air and light</b> all day, without a computer.',
    big: 'soil & dht & ldr ~ uno ~ lcdPart & buzzer',
    know: [['One page after another', 'lcd:Soil moisture|45 % ~ lcd:Temperature|25 C ~ lcd:Light|59 %'], ['It runs on a battery', 'battery ~ num:Vin ~ num:5V']],
    path: 'soil & dht & ldr ~ uno ~ lcd:Soil moisture|22 % ~ beep',
    screen: ['Temperature', '25 C'],
    try: 'lcd:Humidity|60 % ~ lcd:Light: 8 %|Too dark ~ button & lcdPart', ask: 'soil & dht & ldr ~ battery ~ code:showPage()',
  },

  // ---- Bonus projects ----
  c22: {
    cover: 'dice', flow: 'rolling',
    seen: [['boardGame', 'A board game'], ['phone:die', 'A game on a phone'], ['dice', 'Real dice']],
    point: 'The program picks <b>a number nobody can guess</b>.',
    big: 'button ~ uno ~ lcdPart & buzzer',
    know: [['random(1, 7) gives 1 to 6', 'die:1 ~ die:2 ~ die:3 ~ die:4 ~ die:5 ~ die:6'], ['Make each game different', 'num:A0 ~ code:randomSeed() ~ rolling']],
    path: 'press ~ rolling ~ die:4 ~ beep',
    screen: ['You rolled:', '4'],
    try: 'num:20|sides ~ dice ~ rolling & wait', ask: 'code:random(1, 7) ~ num:A0 ~ rolling',
  },

  c23: {
    cover: 'note', flow: 'note',
    seen: [['doorbell', 'A doorbell'], ['greetingCard', 'A greeting card'], ['phone:note', 'A music player']],
    point: 'Each one plays a tune. <b>Yours lets you choose.</b>',
    big: 'button ~ uno ~ buzzer & lcdPart',
    know: [['After the last song, the first', 'lcd:Twinkle Twinkle| ~ lcd:Ode to Joy| ~ lcd:Jingle Bells|'], ['A table of notes', from('c23', 1, fig.cells)]],
    path: 'press ~ num:song + 1 ~ lcd:Ode to Joy| ~ note',
    screen: ['Ode to Joy', ''],
    try: 'note:low ~ note & clock ~ num:4|songs', ask: 'code:tunes[3][7] ~ code:(2 + 1) % 3 ~ lcd:Jingle Bells|',
  },

  c24: {
    cover: 'streetLight:person', flow: 'streetLight:dim',
    seen: [['streetLight', 'A street light'], ['slidingDoor', 'A door that sees you'], ['phone:sun', 'A phone that dims itself']],
    point: 'Dim when nobody is there, bright when somebody comes. <b>That saves energy.</b>',
    big: 'ldr & ir ~ uno ~ lit:white',
    know: [['Three levels of light', 'streetLight:off ~ streetLight:dim ~ streetLight:person'], ['How analogWrite() dims', () => fig.duty([['0', 0, 'off'], ['30', 0.12, 'dim'], ['255', 1, 'bright']])]],
    path: 'moon ~ person ~ num:255 ~ lit:white',
    try: 'code:analogWrite(9, 60) ~ code:delay(5000); ~ lit:white & led:white', ask: 'streetLight:dim ~ ir ~ streetLight:off',
  },

  c25: {
    cover: 'stopwatch', flow: 'stopwatch:3.2',
    seen: [['stopwatch', 'A race'], ['phone:0:42', 'A timer on a phone'], ['microwave', 'A microwave']],
    point: 'The clock keeps counting <b>while the program also watches the button</b>.',
    big: 'button ~ uno ~ lcd:Stopwatch|7.5 s',
    know: [['How much time has passed?', fig.passed], ['Each press changes the state', 'stopwatch:0.0 ~ stopwatch:3.2 ~ stopwatch:9.8']],
    path: 'press ~ code:millis() ~ num:now − start ~ lcd:Stopwatch|7.5 s',
    screen: ['Stopwatch', '7.5 s'],
    try: 'lcd:Stopwatch|7.53 s ~ lcd:Stopwatch|1 min 12 s ~ lcd:7.5 s|Best: 6.9 s', ask: 'code:millis() ~ code:delay(5000); ~ press & stopwatch',
  },

  c26: {
    cover: 'theremin', flow: 'hand & note',
    seen: [['theremin', 'A theremin'], ['tap', 'A tap you never touch'], ['slidingDoor', 'An automatic door']],
    point: 'The player moves their hands in the air and <b>never touches it</b>.',
    big: 'hand ~ uno ~ buzzer & note',
    know: [['Near is high, far is low', 'note:high ~ note:low'], ['A faster wave sounds higher', from('c26', 1, fig.waves)]],
    path: 'hand ~ ping ~ code:map() ~ note',
    try: 'note:low ~ list ~ button & beep', ask: 'hand & note ~ code:noTone(8); ~ quiet',
  },

  c27: {
    cover: 'carWall', flow: 'carWall',
    seen: [['car', 'A car'], ['bus', 'A bus'], ['robotVacuum', 'A robot vacuum']],
    point: 'The closer the wall, <b>the faster the beeps</b>.',
    big: 'ultrasonic ~ uno ~ buzzer & lcdPart',
    know: [['Three zones', from('c27', 0, fig.timeline)], ['Closer means faster beeps', fig.beeps]],
    path: 'wall ~ ping ~ code:delay(distance * 8) ~ beep',
    screen: ['24 cm', 'Slowly'],
    try: 'code:distance < 15 ~ lcd:24 cm|############ ~ ledLit & beep', ask: 'num:5 cm ~ num:20 cm & num:80 cm ~ code:else',
  },

  c28: {
    cover: 'gauge:32', flow: 'gauge:25',
    seen: [['fuelGauge', 'A fuel gauge'], ['thermometer', 'A thermometer'], ['clock', 'A clock']],
    point: 'You can read a pointer <b>quickly and from far away</b>.',
    big: 'dht ~ uno ~ servo',
    know: [['Each temperature has its angle', 'gauge:0 ~ gauge:25 ~ gauge:50'], ['Make the dial', 'dialPaper ~ servo ~ straw']],
    path: 'thermometer ~ dht ~ code:map() ~ gauge:30',
    try: 'dialPaper ~ drops ~ ldr & gauge:40', ask: 'gauge:25 ~ code:!isnan(...) ~ gauge:32',
  },

  c29: {
    cover: 'ship', flow: 'arm:60 & ping',
    seen: [['ship', 'A ship’s radar'], ['plane', 'A plane in the sky'], ['robotVacuum', 'A robot that finds its way']],
    point: 'They look <b>in every direction</b> to find what is around them.',
    big: 'ultrasonic & servo ~ uno ~ lcd:Angle: 70|Dist:  45 cm',
    know: [['Measure at every angle', () => fig.angles([[15, '15°'], [90, '90°'], [165, '165°']], { fan: true, right: true })], ['Two numbers for one place', 'arm:60 ~ ping']],
    path: 'arm:60 ~ wait ~ ping ~ lcd:Angle: 70|Dist:  45 cm',
    screen: ['Angle: 70', 'Dist:  45 cm'],
    try: 'code:angle += 10 ~ lcd:Dist:  12 cm|Too close! ~ lcd:Nearest: 12 cm|at angle 85', ask: 'code:angle += 5 ~ wait ~ num:70° & num:45 cm',
  },

  c30: {
    cover: 'bikeLock', flow: 'padlock',
    seen: [['bikeLock', 'A bicycle lock'], ['safe', 'A safe'], ['keypad', 'A door keypad']],
    point: 'It opens only with <b>the right numbers in the right order</b>.',
    big: 'pot & button ~ uno ~ servo & lcdPart',
    know: [['The secret code is a list', from('c30', 0, fig.cells)], ['Enter one digit at a time', 'knob:40 ~ press ~ num:3×']],
    path: 'num:3 7 1 ~ code:digit != secret[place] ~ check ~ padlock:open',
    screen: ['Enter the code', '3 7 1'],
    try: 'num:? ? ? ~ num:4|digits ~ padlock & wait', ask: 'code:secret[1] ~ code:!= ~ code:finish()',
  },

  c31: {
    cover: 'siren', flow: 'siren',
    seen: [['shop', 'A shop at night'], ['house', 'A house'], ['car', 'A car']],
    point: 'A siren sounds <b>until somebody switches it off</b>.',
    big: 'ir & button ~ uno ~ buzzer & siren',
    know: [['Always in one of three states', 'off ~ on ~ siren'], ['What the sensor tells you', 'door:shut ~ door:open']],
    path: 'door:open ~ num:HIGH|pin 12 ~ code:alarmOn == true ~ siren',
    try: 'note:low & note:high ~ clock & door:open ~ siren & quiet', ask: 'door:open ~ button & siren ~ on & door:open',
  },
};
