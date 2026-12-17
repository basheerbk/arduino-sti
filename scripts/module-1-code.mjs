// Copies the code of classes 2 to 7 (built in src/course/circuits.js) into src/course/module-1-code.js,
// so the lesson notes can show it without loading the simulator.
// Run with the dev server on (npm run dev) whenever circuits.js changes:
//   node scripts/module-1-code.mjs
import { writeFileSync } from 'node:fs';
import { launch, APP } from './lib/browser.mjs';

const { page, close } = await launch({ width: 1200, height: 800 });
try {
  await page.goto(APP);
  const codes = await page.eval(async () => {
    const main = await (await fetch('/src/main.js')).text();
    const wokwi = main.match(/"(\/node_modules\/\.vite\/deps\/@wokwi_elements\.js[^"]*)"/)[1];
    await import(wokwi);
    await import('/src/boards.js');
    const { CIRCUITS } = await import('/src/course/circuits.js');
    return Object.fromEntries(Object.keys(CIRCUITS).map((k) => [k, CIRCUITS[k]().code.trim()]));
  });
  const body = Object.entries(codes).map(([k, c]) => `  ${k}: ${JSON.stringify(c)},`).join('\n');
  writeFileSync('src/course/module-1-code.js', `// Made by scripts/module-1-code.mjs from circuits.js. Do not edit by hand.\nexport const MODULE_1_CODE = {\n${body}\n};\n`);
  console.log('src/course/module-1-code.js:', Object.keys(codes).join(' '));
} finally {
  await close();
}
