// The files of a sketch as tabs above the code: sketch.ino, and others such as pitches.h.
import { h, modal, confirmBox } from './dialogs.js';
import { icon } from './icons.js';

const NAME = /^[A-Za-z_][\w-]{0,39}\.(?:h|hpp|cpp|c|ino)$/;
const MAX_FILES = 20;
const MAX_LENGTH = 200_000;

/** The extra tabs of a project that comes from outside: only good names, and text. */
export function cleanFiles(files) {
  const out = {};
  if (!files || typeof files !== 'object') return out;
  for (const [name, text] of Object.entries(files)) {
    if (NAME.test(name) && !taken(name, Object.keys(out)) && typeof text === 'string' && text.length <= MAX_LENGTH) out[name] = text;
    if (Object.keys(out).length === MAX_FILES) break;
  }
  return out;
}
/** Two names that only differ in small and capital letters would be one file on many computers. */
const taken = (name, names) => ['sketch.ino', ...names].some((n) => n.toLowerCase() === name.toLowerCase());

/** What is wrong with a name for a tab, or null. */
function nameProblem(name, names) {
  if (!name) return 'Type a name, for example pitches.h';
  if (!NAME.test(name)) return 'Use letters, numbers and _ and end with .h, .cpp or .ino, for example pitches.h';
  return taken(name, names) ? `There is already a tab called ${name}` : null;
}

/**
 * Draws the tabs into host and keeps them up to date.
 * @param code     from createCodeEditor()
 * @param onChange called when a tab was added, renamed or removed
 */
export function fileTabs(host, code, onChange) {
  const tab = (name, label) => {
    const on = code.open === name;
    const b = h('button', `file-tab${on ? ' on' : ''}`);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(on));
    if (!name) b.innerHTML = icon('code', 14);
    b.append(label);
    b.onclick = () => {
      if (code.open !== name) code.show(name);
      code.focus();
    };
    if (!name || !on) return b;
    const more = h('button', 'file-more');
    more.type = 'button';
    more.innerHTML = icon('more', 14);
    more.title = 'Rename or delete this tab';
    more.setAttribute('aria-label', `Rename or delete ${name}`);
    more.onclick = () => editDialog(name);
    return h('span', 'file-pair', b, more);
  };

  const strip = h('div', 'file-strip');
  strip.setAttribute('role', 'tablist');
  strip.setAttribute('aria-label', 'Files of the sketch');
  const add = h('button', 'file-add', '+');
  add.type = 'button';
  add.setAttribute('aria-label', 'Add a tab');
  add.onclick = newDialog;
  host.replaceChildren(strip, add);

  function draw() {
    const full = code.names.length >= MAX_FILES;
    add.disabled = full;
    add.title = full ? `A sketch can have ${MAX_FILES} extra tabs here` : 'Add a tab, for example pitches.h';
    host.classList.toggle('many', code.names.length > 0);
    strip.replaceChildren(tab('', 'sketch.ino'), ...code.names.map((n) => tab(n, n)));
    toOpen();
  }
  /** Scrolls the strip so that the open tab can be seen. */
  function toOpen() {
    const on = strip.querySelector('.on');
    if (!on) return;
    const box = on.parentElement === strip ? on : on.parentElement;
    const [a, b] = [strip.getBoundingClientRect(), box.getBoundingClientRect()];
    if (b.left < a.left) strip.scrollLeft -= a.left - b.left;
    else if (b.right > a.right) strip.scrollLeft += b.right - a.right;
  }
  new ResizeObserver(toOpen).observe(strip); // on a phone the code opens later

  /** A dialog with a file name. done(name) is called with a good one. */
  function nameDialog({ title, value, note, ok, extra, done, others }) {
    const input = h('input', 'file-name');
    input.value = value;
    input.placeholder = 'pitches.h';
    input.maxLength = 48;
    input.spellcheck = false;
    input.autocapitalize = 'off';
    input.setAttribute('autofocus', '');
    input.setAttribute('aria-label', 'File name');
    const problem = h('p', 'file-problem');
    problem.hidden = true;
    const okBtn = h('button', 'btn primary', ok);
    const cancel = h('button', 'btn', 'Cancel');
    cancel.type = 'button';
    cancel.onclick = () => m.close();
    const form = h('form', null, h('p', 'confirm-text', note), input, problem, h('div', 'modal-actions', ...(extra ? [extra, h('span', 'spacer')] : []), cancel, okBtn));
    form.onsubmit = (e) => {
      e.preventDefault();
      let name = input.value.trim();
      if (name && !name.includes('.')) name += '.h';
      const wrong = nameProblem(name, others);
      problem.textContent = wrong ?? '';
      problem.hidden = !wrong;
      if (wrong) return input.focus();
      m.close();
      done(name);
    };
    const m = modal(form, { title, className: 'small' });
    setTimeout(() => input.select(), 40);
    return m;
  }

  function newDialog() {
    nameDialog({
      title: 'New tab',
      value: missingInclude(code),
      note: 'A .h file is for things you #include, such as the notes of a melody. A .ino or .cpp tab becomes part of the sketch.',
      ok: 'Add',
      others: code.names,
      done(name) {
        code.add(name, '');
        onChange?.();
        code.focus();
      },
    });
  }

  function editDialog(name) {
    const del = h('button', 'btn danger', 'Delete');
    del.type = 'button';
    const m = nameDialog({
      title: name,
      value: name,
      note: 'Change the name of this tab. If the sketch has an #include with the old name, change that too.',
      ok: 'Rename',
      extra: del,
      others: code.names.filter((n) => n !== name),
      done(to) {
        if (to === name) return;
        code.rename(name, to);
        onChange?.();
      },
    });
    del.onclick = async () => {
      m.close();
      if (code.text(name).trim() && !(await confirmBox(`Delete ${name} and everything in it?`, { title: 'Delete this tab?', ok: 'Delete', danger: true }))) return;
      code.remove(name);
      onChange?.();
    };
  }

  code.onTabs = draw;
  draw();
}

/** The first #include "…" of the sketch that has no tab yet: likely the one to add. */
function missingInclude(code) {
  const wanted = (code.result?.errors ?? []).map((e) => /^"([^"]+)" isn't available/.exec(e.message)?.[1]).find((n) => n && NAME.test(n));
  return wanted && !taken(wanted, code.names) ? wanted : '';
}
