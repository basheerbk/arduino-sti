// What the public pages (home.html, course.html) share: the lesson list and the header.
import { MODULE_1 } from '../course/module-1.js';
import { MORE } from '../course/more-lessons.js';
import { BRAND } from './brand.js';
import { SETUP_KEY } from './config.js';

export const lessons = Object.entries({ ...MORE, ...MODULE_1 })
  .map(([id, l]) => ({ id, module: 'Module 1', ...l }))
  .sort((a, b) => a.number - b.number);
export const modules = [...new Set(lessons.map((l) => l.module))];
/** What each module is about, for the public pages. */
export const ABOUT = {
  Introduction: ['Getting started with Arduino', 'Know the Uno board and run your first program.'],
  'Module 1': ['Digital outputs and inputs', 'Control LEDs and a buzzer, read a button, and join them into a working crossing.'],
  'Module 2': ['Sensors and LCD display', 'Read light, sound, temperature and humidity, and show the values on a screen.'],
  'Module 3': ['Distance and motion control', 'Detect objects, measure distance, and drive servo and stepper motors.'],
  'Module 4': ['Smart monitoring systems', 'Measure soil moisture and water level, and build a plant station that runs on a battery.'],
  'Bonus project': ['Smart device projects', 'Ten independent builds, from a smart street light to a door alarm.'],
};
export const TINTS = ['#0d9488', '#2563eb', '#7c3aed', '#db2777', '#d97706', '#16803c'];

export function setUpHeader(title) {
  for (const e of document.querySelectorAll('[data-name]')) e.textContent = BRAND.name;
  for (const e of document.querySelectorAll('[data-line]')) e.textContent = BRAND.line;
  document.title = `${title} · ${BRAND.name}`;
  // Someone already signed in wants their lessons, not the sign-in page.
  if (localStorage.getItem(SETUP_KEY)) {
    const link = document.querySelector('.who a');
    link.textContent = 'My course';
    link.href = '/learn.html';
  }
}
