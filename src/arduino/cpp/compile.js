// The way in: a sketch (and its extra tabs) → a JavaScript program for the virtual board.
//
//   text → preprocess.js → tokens → parser.js → tree → gen.js, exprs.js, builtins.js → JavaScript
import { currentBoard } from '../../boards.js';
import { CompileError } from './errors.js';
import { preprocess } from './preprocess.js';
import { Parser } from './parser.js';
import { SketchGen, builtins, otherBuiltins, functionNames, STRING_METHODS } from './builtins.js';
import { Env, constantNames, kitLibraries, libraryClasses, readyObjects, methodNames } from './libmeta.js';
import { textNames } from './libtext.js';
import { target } from './types.js';

/**
 * Room for global variables, and what the board's own software takes of it: always, with Serial,
 * and with a library. The Uno's numbers were measured with the real compiler. An ESP32 has much
 * more, but only 124,580 bytes are for variables like these; its core is about 21,000.
 */
const MEMORY = {
  uno: { size: 2048, core: 9, serial: 179, heap: 10, libs: { 'Wire.h': 216, 'Servo.h': 37 } },
  esp32: { size: 124580, core: 21000, serial: 0, heap: 0, libs: {} },
};
const TRIES = 20;

/**
 * Translates a sketch for the board of the open project.
 * @param source the sketch
 * @param tabs   its other files: { 'pitches.h': '…' }
 * @returns { ok: true, code, factory, usesSerial, includes, files, memory } or { ok: false, errors: [{ line, col, message, file }] }
 *   factory($, $lib) → { init, setup, loop, serialEvent } generator functions. file is null for the sketch itself.
 */
export function compile(source, tabs = {}) {
  target.wide = currentBoard().type === 'esp32';
  const env = new Env(builtins(), otherBuiltins());
  let files = [];
  let from = new Map();
  const fail = (errors) => ({ ok: false, errors: tidy(errors, files, from) });
  try {
    const pp = preprocess(source, tabs, env);
    ({ files, from } = pp);
    const items = new Parser(pp.toks, env).parseProgram();
    // A variable whose address is taken has to live in an array. The generator only finds that
    // out on the way, so it starts again until it knows them all.
    const keep = { boxed: new Set() };
    let gen;
    let code;
    for (let i = 0; i < TRIES; i++) {
      gen = new SketchGen(env, files, keep);
      code = gen.program(items);
      if (!gen.again) break;
    }
    if (gen.errors.length) return fail(gen.errors);
    const memory = memoryUse(gen, code, env.includes, pp.toks.some((t) => t.t === 'id' && HEAP.has(t.v)));
    if (memory.used > memory.size) return fail([new CompileError(tooMuch(memory))]);
    return { ok: true, code, factory: new Function('$', '$lib', code), usesSerial: gen.uses.has('Serial'), includes: [...env.includes], files, memory };
  } catch (e) {
    if (e instanceof CompileError) return fail([e]);
    if (e instanceof RangeError) return fail([new CompileError('this sketch is nested too deeply for the simulator')]);
    // A mistake in the translator itself: the page goes on working, and the sketch can be changed.
    console.error(e);
    return fail([new CompileError(`internal translator error: ${e.message}`)]);
  }
}

/** Words that bring in malloc(), which needs some variables of its own. */
const HEAP = new Set(['String', 'new', 'malloc', 'calloc', 'realloc', 'strdup']);
function memoryUse(gen, code, includes, usesHeap) {
  const { size, core, serial, heap, libs } = MEMORY[target.wide ? 'esp32' : 'uno'];
  let used = gen.globalBytes(code) + core;
  if (usesHeap) used += heap;
  if (gen.uses.has('Serial') || includes.has('DHT.h')) used += serial; // the DHT library brings Serial along
  for (const h of includes) used += libs[h] ?? 0;
  return { used, size };
}
function tooMuch({ used, size }) {
  const what = `Not enough memory: the global variables${target.wide ? '' : ' and texts'} of this sketch need ${used} bytes, but ${target.wide ? 'an ESP32' : 'an Uno'} has ${size}.`;
  return `${what} ${target.wide ? 'Make your arrays smaller.' : 'Make your arrays smaller, or put texts in F("...").'}`;
}

/** Sorted, without repeats, and with the name of the tab. A mistake inside a library is shown at its #include. */
function tidy(errors, files, from) {
  const seen = new Set();
  const out = [];
  for (let { line, col, f = 0, message } of errors) {
    if (from.has(f)) {
      message = `${files[f]} doesn't work with this sketch: ${message}. Does the sketch use a name that belongs to the library?`;
      while (from.has(f)) ({ line, col, f } = from.get(f)); // one library can bring in another
    }
    const key = `${f}:${line}:${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ line, col, message, file: f ? files[f] ?? null : null, f });
  }
  return out.sort((a, b) => a.f - b.f || a.line - b.line).map(({ f, ...e }) => e);
}

/** What the editor suggests, for the board of the open project. */
export function knownNames() {
  const esp32 = currentBoard().type === 'esp32';
  target.wide = esp32;
  return {
    esp32,
    constants: constantNames(esp32),
    functions: functionNames(esp32),
    libraries: kitLibraries(esp32),
    classes: libraryClasses(esp32),
    objects: readyObjects(esp32),
    methods: (cls) => (cls === 'String' ? STRING_METHODS : methodNames(cls)),
    broughtBy: textNames, // header → names
  };
}
