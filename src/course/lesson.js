// Lesson mode.
//   ?class=c02         student: steps and slides beside the simulator
//   ?class=c02&teach   teacher: the same, with slides, camera and recording, switched with one key
// Both build the circuit by hand. The board changes by itself only when asked: Show me, or start again.
import { LESSONS, stepState } from './lessons.js';
import { h, toast, modal } from '../ui/dialogs.js';
import { createRecorder } from './recorder.js';
import { buildGuides, codeChange } from './guide.js';
import { fillIn, followGuide, snapshot } from './fill.js';
import { slideView } from './slides.js';
import { LAST_TAUGHT_KEY } from '../lms/config.js';
import { trial, own } from '../lms/gate.js';
import './lesson.css';

const query = new URLSearchParams(location.search);
export const lessonId = LESSONS[query.get('class')] ? query.get('class') : null;
export const teaching = !!lessonId && query.has('teach');
/** What the free lesson has to try without the course. Its own circuit is only the board. */
export const TRIAL_PARTS = ['wire', 'breadboard', 'led', 'resistor', 'uno'];

// Teaching a class keeps its own place, apart from the learner's progress.
const PROGRESS_KEY = own(teaching ? 'uno-sim-teaching' : 'uno-sim-progress');

function readProgress() {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY)) ?? {};
  } catch {
    return {};
  }
}

export function openLesson(id, teach = false) {
  location.href = `${location.pathname}?class=${id}${teach ? '&teach' : ''}`;
}

const MODULE_NAMES = {
  Introduction: 'Introduction',
  'Module 1': 'Module 1: Outputs and buttons',
  'Module 2': 'Module 2: Sensors and display',
  'Module 3': 'Module 3: Distance and motion',
  'Module 4': 'Module 4: Real-world monitoring',
  'Bonus project': 'Bonus projects',
};

/** Cards for picking the class to teach, under the name of their module. */
function lessonList() {
  return h(
    'div',
    'lesson-list',
    ...Object.entries(LESSONS).flatMap(([id, l], i, all) => {
      const card = h('button', 'lesson-card', h('span', 'num', `Class ${l.number}`), h('b', null, l.title), h('span', 'muted', `${l.steps.length} steps`));
      card.onclick = () => openLesson(id, true);
      const first = l.module !== all[i - 1]?.[1].module;
      return first ? [h('h4', 'lesson-module', MODULE_NAMES[l.module]), card] : [card];
    }),
  );
}

/**
 * Asks a teacher how to use the app (learners are never asked). Learning is the plain simulator: students follow the recorded
 * video elsewhere and build here. Teaching picks a class to present and record.
 * @param onPractice  called when the plain simulator is wanted, also if the dialog is just closed
 */
export function chooseMode({ onPractice } = {}) {
  let teach = false;
  const card = (cls, title, text, onClick) => {
    const b = h('button', `mode-card ${cls}`, h('b', null, title), h('span', 'muted', text));
    b.onclick = onClick;
    return b;
  };
  const m = modal(
    h(
      'div',
      'mode-pick',
      h('h2', null, 'How do you want to start?'),
      h(
        'div',
        'mode-cards',
        card('learn', 'Learning mode', 'Open the simulator and build along with the video.', () => {
          if (lessonId) location.href = `${location.pathname}?practice`;
          else m.close();
        }),
        card('teach', 'Teaching mode', 'Present the slides, build the circuit and record your video.', () => {
          teach = true;
          modal(lessonList(), { title: 'Which class are you teaching?', className: 'small', onClose: () => onPractice?.() });
        }),
      ),
    ),
    { className: 'small', onClose: () => !teach && onPractice?.() },
  );
}

/**
 * @param app { editor, code, stop(), isRunning(), loadProject(p), savedProject(), onPhoneTab() }
 */
export async function startLesson(app) {
  const lesson = LESSONS[lessonId];
  const { editor } = app;
  const saved = readProgress()[lessonId];
  let step = Math.min(saved?.step ?? 0, lesson.steps.length - 1);
  let slide = 0;
  let tab = 'steps';
  let presenting = false;
  let guideOn = true;
  const lit = new Set(); // code lines the teacher picked by clicking line numbers
  const wiring = (i) => !!(lesson.steps[i].parts || lesson.steps[i].wires);

  document.body.classList.add('lesson-mode');
  if (teaching) {
    document.body.classList.add('teach', 'caption', 'show-parts');
    localStorage.setItem(LAST_TAUGHT_KEY, lessonId); // /teach offers it again
  }
  document.getElementById('layout').classList.remove('code-hidden');
  document.title = `Class ${lesson.number}: ${lesson.title}`;

  // Show only the parts this class uses, so a beginner doesn't have to hunt for them.
  // "All parts" (or a search) brings back the rest.
  const used = new Set(['wire', ...lesson.circuit().parts.map((p) => p.type), ...(trial ? TRIAL_PARTS : [])]);
  for (const section of document.querySelectorAll('.pal-group')) {
    for (const item of section.querySelectorAll('.pal-item')) item.classList.toggle('extra', !used.has(item.dataset.type));
    section.classList.toggle('extra', !section.querySelector('.pal-item:not(.extra)'));
  }
  const palette = document.querySelector('.palette');
  const showAll = h('button', 'btn small pal-more', 'All parts');
  showAll.onclick = () => {
    const few = palette.classList.toggle('lesson-parts');
    showAll.textContent = few ? 'All parts' : 'Fewer';
    showAll.title = few ? 'Show every part, not only the ones in this lesson' : 'Show only the parts in this lesson';
  };
  showAll.onclick();
  palette.append(showAll);

  // Frame the finished circuit once, so the view doesn't jump as parts are added.
  await app.loadProject(stepState(lesson, lesson.steps.length - 1));
  await new Promise((r) => requestAnimationFrame(r));
  const bounds = editor.bounds();
  const guides = buildGuides(editor, lesson);
  const goal = snapshot(editor);
  // With the background removed the canvas runs under the presenter, so keep the circuit left of them.
  let zoomed = false;
  const fitCircuit = () => {
    zoomed = false;
    editor.fit(bounds, document.body.classList.contains('cutout') ? innerWidth * 0.3 : 0);
  };
  const frame = () => requestAnimationFrame(fitCircuit);

  let busy = false;
  /** Runs one change of the board at a time, with the simulation stopped and no wire half drawn. */
  async function rebuild(work) {
    if (busy) return;
    busy = true;
    try {
      if (app.isRunning()) app.stop();
      editor.cancelWire();
      editor.cancelDrag();
      await work();
      mark();
    } finally {
      busy = false;
    }
  }

  const setCode = (text) => {
    if (app.code.value === text) return false;
    app.code.value = text;
    return true;
  };

  /** Adds what this step still needs, and keeps everything built so far. One undo takes it back. */
  const showMe = () =>
    rebuild(async () => {
      const s = lesson.steps[step];
      const upTo = stepState(lesson, step);
      const own = new Set(s.parts);
      const { project, changed } = fillIn(
        editor,
        goal,
        { parts: upTo.parts.map((p) => p.id), wires: new Set(upTo.wires.map((w) => w.id)) },
        Object.fromEntries(upTo.parts.filter((p) => own.has(p.id)).map((p) => [p.id, p.props])),
      );
      if (changed) await editor.change(project);
      // The code is the learner's own: only a step about code, or running it, fills it in.
      const typed = !!(s.code || !(s.parts || s.wires)) && setCode(upTo.code);
      toast(
        changed ? 'Added what was missing. Ctrl+Z on the circuit takes it back.' : typed ? 'Filled in the code. Ctrl+Z in the code takes it back.' : 'This step is already done.',
        'ok',
      );
    });

  /** Clears the board back to how this step begins. */
  const startAgain = () =>
    rebuild(async () => {
      const from = stepState(lesson, Math.max(0, step - 1));
      await editor.change(from);
      if (lesson.steps[step].code || lesson.steps[step].start) setCode(from.code);
      toast('Back to the start of this step. Ctrl+Z on the circuit takes it back.', 'ok');
    });

  const pointOut = () => editor.setGuide(guideOn ? followGuide(guides[step], editor, goal) : null);
  // The hints follow the board when it is moved, removed or put back.
  const { onChange } = editor;
  let pointing = 0;
  editor.onChange = () => {
    onChange?.();
    cancelAnimationFrame(pointing);
    pointing = requestAnimationFrame(pointOut);
  };

  /** Glow the places this step connects, its part in the list, and its new lines of code. */
  function mark() {
    pointOut();
    const types = new Set((lesson.steps[step].parts ?? []).map((id) => lesson.circuit().parts.find((p) => p.id === id).type));
    for (const item of document.querySelectorAll('.pal-item')) item.classList.toggle('guide', guideOn && types.has(item.dataset.type));
    lit.clear();
    const change = codeChange(lesson, step);
    app.code.spotlight(guideOn && app.code.value === change.code ? change.lines.map((i) => i + 1) : []);
  }

  /** The new lines of this step, for the student to type. */
  function newCode() {
    const { code, lines } = codeChange(lesson, step);
    if (!lines.length) return '';
    const all = code.split('\n');
    return h('div', 'lesson-code', h('span', 'muted', 'New code'), h('pre', null, lines.map((i) => all[i]).join('\n')));
  }

  // ---------------------------------------------------------------- Panel (student)

  const panel = document.getElementById('lesson');
  const body = h('div', 'lesson-body');
  const tabs = h('div', 'lesson-tabs');
  const exit = h('button', 'lesson-exit', '✕');
  exit.title = 'Leave the lesson';
  exit.onclick = () => (location.href = trial ? `/learn.html#/${lessonId}` : `${location.pathname}?start`);
  panel.append(h('div', 'lesson-head', h('div', null, h('span', 'num', `Class ${lesson.number}`), h('h2', null, lesson.title)), exit), tabs, body);

  function remember(done = false) {
    const all = readProgress();
    all[lessonId] = { step, done: done || !!all[lessonId]?.done };
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  }

  const button = (cls, text, onClick, disabled = false) => {
    const b = h('button', cls, text);
    b.onclick = onClick;
    b.disabled = disabled;
    return b;
  };

  function render() {
    tabs.replaceChildren(
      ...['steps', 'slides'].map((t) =>
        button(`lesson-tab${tab === t ? ' active' : ''}`, t === 'steps' ? 'Build' : 'Learn', () => {
          tab = t;
          render();
          frame();
        }),
      ),
    );
    document.body.classList.toggle('lesson-wide', tab === 'slides' && !teaching);

    if (tab === 'slides') {
      body.replaceChildren(
        slideView(lesson.slides[slide]),
        h(
          'div',
          'lesson-nav',
          button('btn', '‹ Back', () => goSlide(slide - 1), slide === 0),
          h('span', 'muted', `${slide + 1} / ${lesson.slides.length}`),
          button('btn', 'Next ›', () => goSlide(slide + 1), slide === lesson.slides.length - 1),
        ),
        button('btn', 'Full screen', () => present(true)),
      );
    } else {
      const s = lesson.steps[step];
      const last = step === lesson.steps.length - 1;
      const dots = h('div', 'lesson-dots', ...lesson.steps.map((x, i) => {
        const d = button(`dot${i === step ? ' active' : i < step ? ' past' : ''}`, '', () => goStep(i));
        d.title = `${i + 1}. ${x.title}`;
        return d;
      }));
      body.replaceChildren(
        dots,
        h('span', 'muted', `Step ${step + 1} of ${lesson.steps.length}`),
        h('h3', null, s.title),
        h('p', null, s.text),
        newCode(),
        h(
          'div',
          'lesson-help',
          s.start ? null : button('btn', 'Show me', showMe),
          button('btn', s.start ? 'Start fresh' : 'Start this step again', startAgain),
        ),
        h(
          'div',
          'lesson-nav',
          button('btn', '‹ Back', () => goStep(step - 1), step === 0),
          last
            ? button('btn primary', 'Finish', () => {
                remember(true);
                toast(`Class ${lesson.number} completed`, 'ok');
              })
            : button('btn primary', 'Next ›', () => goStep(step + 1)),
        ),
      );
    }
    caption.textContent = `${step + 1}. ${lesson.steps[step].title}`;
    if (presenting) stage.replaceChildren(slideView(lesson.slides[slide]));
  }

  function goSlide(i) {
    slide = Math.max(0, Math.min(lesson.slides.length - 1, i));
    render();
  }

  /** Moves the hints on. What has been built stays, and so does the view. */
  function goStep(i) {
    const next = Math.max(0, Math.min(lesson.steps.length - 1, i));
    if (next === step || busy) return;
    step = next;
    editor.cancelWire();
    if (app.isRunning() && (wiring(step) || lesson.steps[step].code)) {
      app.stop();
      toast('Stopped the simulation, so you can build this step.');
    }
    remember();
    render();
    mark();
  }

  /** One press forward or back: a slide while they are up, else a step. */
  const move = (by) => (presenting ? goSlide(slide + by) : goStep(step + by));

  // ---------------------------------------------------------------- Full-screen slides

  const stage = h('div', 'presenter-stage');
  const presenter = h('div', 'presenter', stage);
  const close = button('presenter-close', teaching ? 'Circuit (S)' : 'Close (Esc)', () => closePresenter());
  presenter.append(close);
  presenter.hidden = true;
  document.body.append(presenter);

  // Teach mode shows one of three things: the slides, the circuit, or the code.
  let teachView = 'presentation';
  let lastWork = 'circuit'; // where S goes back to
  const viewButtons = {};
  let framed = null; // the view the circuit was last fitted to
  function setView(v) {
    teachView = v;
    if (v !== 'presentation') lastWork = v;
    document.body.classList.toggle('teach-circuit', v === 'circuit');
    document.body.classList.toggle('teach-code', v === 'code');
    for (const [name, b] of Object.entries(viewButtons)) b.classList.toggle('primary', name === v);
    present(v === 'presentation');
    // Coming back from the slides keeps the zoom; a different layout needs a new fit.
    if (v === 'presentation' || v === framed) return;
    framed = v;
    frame();
  }
  const closePresenter = () => (teaching ? setView(lastWork) : present(false));

  function present(on) {
    presenting = on;
    document.body.classList.toggle('presenting', on);
    presenter.hidden = !on;
    if (on) document.activeElement?.blur(); // or the keys would go on typing in the code behind
    render();
  }
  stage.addEventListener('click', () => goSlide(slide + 1));

  const caption = h('div', 'step-caption');
  document.getElementById('stage').append(caption);

  // ---------------------------------------------------------------- Keys

  const typing = (e) => e.target.closest?.('input, textarea, select, [contenteditable], .cm-editor, .modal');

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || typing(e)) return;
    const key = e.key.toLowerCase();
    const forward = key === 'arrowright' || key === 'pagedown'; // PageUp/Down: presentation clickers
    const back = key === 'arrowleft' || key === 'pageup';
    if (forward || back) {
      const by = forward ? 1 : -1;
      if (!teaching && tab === 'slides') goSlide(slide + by);
      else if (presenting || teaching) move(by);
      else return;
      e.preventDefault();
    } else if (key === 'escape' && presenting) closePresenter();
    else if (teaching && teachKeys[key]) {
      e.preventDefault();
      teachKeys[key]();
    }
  });

  // A presentation clicker keeps working after a click into the code.
  if (teaching) {
    window.addEventListener(
      'keydown',
      (e) => {
        if ((e.key !== 'PageDown' && e.key !== 'PageUp') || e.ctrlKey || e.metaKey || e.altKey || !e.target.closest?.('.cm-editor')) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) move(e.key === 'PageDown' ? 1 : -1);
      },
      true,
    );
  }

  // ---------------------------------------------------------------- Teach mode extras

  const mouse = { x: innerWidth / 3, y: innerHeight / 2 };
  const toggle = (name) => {
    document.body.classList.toggle(name);
    frame();
  };
  const teachKeys = {
    s: () => setView(teachView === 'presentation' ? lastWork : 'presentation'),
    1: () => setView('presentation'),
    2: () => setView('circuit'),
    3: () => setView('code'),
    z: () => {
      zoomed = !zoomed;
      if (!zoomed) return fitCircuit();
      const r = editor.canvas.getBoundingClientRect();
      const over = mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
      editor.zoomBy(1.8, over ? mouse.x : undefined, over ? mouse.y : undefined);
    },
    b: () => !presenting && showMe(),
    p: () => toggle('show-parts'),
    c: () => recorder.toggleCamera(),
    v: () => recorder.toggleRecord(),
    k: () => recorder.togglePause(),
    x: () => recorder.toggleGreen(),
    '[': () => recorder.adjustGreen(-0.02),
    ']': () => recorder.adjustGreen(0.02),
    h: () => document.body.classList.toggle('caption'),
    g: () => {
      guideOn = !guideOn;
      mark();
    },
    f: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
  };

  let recorder = null;
  let onAir = false; // recording, and not paused
  let wake = null; // shows the bar for a moment
  let rest = null; // hides it
  if (teaching) {
    recorder = createRecorder({
      fileName: `class${String(lesson.number).padStart(2, '0')}-${lessonId}`,
      // The camera takes a column on the right; the lesson moves over to make room.
      onCamera: (on) => {
        document.body.classList.toggle('show-camera', on);
        frame();
      },
      // While recording, the bar turns into a small see-through one, and starts out of sight.
      onRecording: (on, paused) => {
        document.body.classList.toggle('recording', on);
        const hidden = on && !paused;
        if (document.body.classList.toggle('on-air', hidden) !== onAir) {
          onAir = hidden;
          if (hidden) rest?.();
          else wake?.();
        }
      },
    });
    if (lesson.serial) document.body.classList.add('show-serial');

    // The bar: the three views, the camera, recording and the list of lessons. Everything else is under "More", or on a key.
    for (const [name, label] of [['presentation', 'Presentation'], ['circuit', 'Circuit'], ['code', 'Code']]) {
      viewButtons[name] = button('btn small', label, () => setView(name));
    }
    const more = h(
      'div',
      'teach-more',
      h('div', 'row', button('btn small', '‹ Back', () => move(-1)), button('btn small', 'Next ›', () => move(1))),
      button('btn small', 'Show me (B)', showMe),
      button('btn small', 'Start this step again', startAgain),
      ...recorder.buttons,
    );
    const moreButton = button('btn small more-btn', 'More ⋯', () => more.classList.toggle('open'));
    // Only while recording: no menu to open, just what is needed mid-lesson.
    const air = (text, label, onClick) => {
      const b = button('btn small air', text, onClick);
      b.setAttribute('aria-label', label);
      return b;
    };
    const bar = h(
      'div',
      'teach-bar',
      air('‹', 'Back', () => move(-1)),
      ...Object.values(viewButtons),
      air('›', 'Next', () => move(1)),
      air('❚❚', 'Pause', () => recorder.togglePause()),
      air('■', 'Stop', () => recorder.toggleRecord()),
      recorder.camButton,
      recorder.recButton,
      button('btn small', 'Lessons', () => (location.href = '/teach/#lessons')),
      moreButton,
      more,
    );
    document.body.append(bar);

    // Click line numbers to light up the lines being explained; click again to let go.
    app.code.onLineClick = (n) => {
      if (!lit.delete(n)) lit.add(n);
      app.code.spotlight([...lit].sort((a, b) => a - b));
    };

    // The controls and cursor effects: the bar hides when the mouse rests.
    const halo = h('div', 'cursor-halo');
    document.body.append(halo);
    let idle = 0;
    rest = () => {
      clearTimeout(idle);
      bar.classList.remove('show');
      more.classList.remove('open');
    };
    wake = (ms = 1800) => {
      bar.classList.add('show');
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (document.body.classList.contains('recording') && !onAir) return; // paused: stay, to carry on or stop
        if (more.classList.contains('open') && bar.matches(':hover')) return wake(); // still choosing
        rest();
      }, ms);
    };
    window.addEventListener(
      'pointermove',
      (e) => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        halo.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
        if (e.clientY > innerHeight - 90) wake();
      },
      true,
    );
    window.addEventListener(
      'pointerdown',
      (e) => {
        const ripple = h('div', 'click-ripple');
        ripple.style.left = `${e.clientX}px`;
        ripple.style.top = `${e.clientY}px`;
        document.body.append(ripple);
        setTimeout(() => ripple.remove(), 500);
      },
      true,
    );
    wake(8000); // long enough to see what is there
  }

  window.addEventListener('resize', frame);

  // Everyone gets back the work they left; otherwise show the current step's starting point.
  const mine = saved && app.savedProject();
  await app.loadProject(mine || stepState(lesson, Math.max(0, step - 1)));
  remember();
  render();
  mark();
  frame();
  if (teaching) {
    const begun = mine && (step > 0 || mine.wires?.length > 0 || mine.parts?.some((p) => p.type !== 'uno' && p.type !== 'breadboard'));
    setView(begun ? 'circuit' : 'presentation');
    recorder.startCamera();
    if (begun) offerFresh();
  }

  /** A class taught before: carry on (also if the box is just closed), or begin with an empty board. */
  function offerFresh() {
    const on = button('btn primary', 'Continue', () => m.close());
    const fresh = button('btn', 'Start fresh', async () => {
      m.close();
      goStep(0);
      await rebuild(async () => {
        const from = stepState(lesson, 0);
        await editor.change(from);
        setCode(from.code);
      });
      setView('presentation');
    });
    const m = modal([h('p', 'confirm-text', `Your circuit is still here, at step ${step + 1} of ${lesson.steps.length}.`), h('div', 'modal-actions', fresh, on)], {
      title: 'Carry on with this class?',
      className: 'small',
    });
  }
}
