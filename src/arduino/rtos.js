// FreeRTOS on the virtual ESP32: tasks, queues, semaphores, notifications and software timers.
// These functions become methods of the virtual board ($), next to the Arduino ones.
//
// Every task is a generator of its own. They share one clock: while one task waits, another one
// runs, and tasks that are ready at the same time take turns of a millisecond. The two processor
// cores of an ESP32 are only used to decide which tasks may run side by side.
import { SketchError, Ptr } from './cpp/memory.js';

const MS = 16_000; // cycles in a tick of FreeRTOS (1 ms)
const FOREVER = 4294967295; // portMAX_DELAY
export const RUN = 0, WAIT_TIME = 1, WAIT_SIGNAL = 6, GONE = 7;

const need = (x, what) => {
  if (x === null || x === undefined) throw new SketchError(what);
  return x;
};
const QUEUE = 'this queue was never made — call xQueueCreate() first';
const SEMAPHORE = 'this semaphore was never made — call xSemaphoreCreateMutex() or xSemaphoreCreateBinary() first';
const store = (p, v) => {
  if (p !== null && p !== undefined) p.a[p.i] = v;
};

/** Keeps the bytes that p points to (or the text or pointer itself, which has no bytes). */
function save($, p, size) {
  if (p instanceof Ptr && Array.isArray(p.a) && (p.a[p.i] === null || typeof p.a[p.i] !== 'object' || !p.a[p.i].buffer)) return { value: p.a[p.i] };
  const bytes = new Uint8Array(size);
  $.memcpy(new Ptr(bytes, 0), p, size);
  return { bytes };
}
function load($, p, item, size) {
  if (item.bytes) $.memcpy(p, new Ptr(item.bytes, 0), size);
  else p.a[p.i] = item.value;
}

export const RTOS = {
  // ---------- which task runs

  /** The task that runs now. Until another one is made, there is only the one of loop(). */
  thisTask() {
    if (!this.task) {
      this.task = { name: 'loopTask', prio: 1, core: 1, main: this.main, ran: 0, note: 0 };
      const rest = function* () {
        for (;;) yield* this.waitCycles(Infinity);
      };
      this.idle = { name: 'IDLE', prio: -1, core: null, main: rest.call(this), ran: 0, note: 0, state: RUN };
      this.tasks = [this.task, this.idle];
      this.turns = 0;
    }
    return this.task;
  },
  /** Puts the running task aside and goes on with the one whose turn it is. */
  nextTask() {
    this.repick = false;
    const now = this.now;
    Object.assign(this.task, { state: this.state, waitUntil: this.waitUntil, waitPin: this.waitPin, waitOn: this.waitOn, woke: this.woke, wokeAt: this.wokeAt, ln: this.ln });
    const ready = [];
    let soonest = this.idle;
    for (const t of this.tasks) {
      if (t.off) continue;
      if (t.state !== RUN && (t.woke || t.waitUntil <= now)) {
        t.state = RUN;
        t.woke = false;
      }
      if (t.state === RUN) ready.push(t);
      else if (t.waitUntil < soonest.waitUntil || soonest === this.idle) soonest = t;
    }
    let t = soonest;
    this.sliceEnd = Infinity;
    if (ready.length) {
      // the most important tasks get the two cores, and take turns here
      ready.sort((a, b) => b.prio - a.prio || a.ran - b.ran);
      const cores = [null, null];
      for (const x of ready) {
        const c = x.core ?? (cores[0] ? 1 : 0);
        if (!cores[c]) cores[c] = x;
      }
      const [a, b] = cores;
      t = !a ? b : !b || a.ran < b.ran ? a : b;
      this.sliceEnd = now + MS;
      for (const x of this.tasks) if (x.state !== RUN && !x.off && x.waitUntil > now) this.sliceEnd = Math.min(this.sliceEnd, x.waitUntil);
    }
    t.ran = ++this.turns;
    this.task = t;
    this.main = t.main;
    this.state = t.state ?? RUN;
    this.waitUntil = t.waitUntil ?? Infinity;
    this.waitPin = t.waitPin ?? -1;
    this.waitOn = t.waitOn ?? null;
    this.woke = t.woke ?? false;
    this.wokeAt = t.wokeAt ?? 0;
    this.ln = t.ln ?? 0;
  },
  /** The other tasks get a look in as soon as the running one can stop. */
  yieldTask() {
    if (!this.tasks) return;
    this.repick = true;
    if (!this.inIsr) this.lim = 0;
  },
  /** Something happened that tasks may be waiting for. */
  signal(on) {
    this.wake(WAIT_SIGNAL, on);
    this.yieldTask();
  },
  /** Waits until ready() is true; false when the time (in ticks) is over. */
  *waitFor(on, ticks, ready) {
    const end = ticks >= FOREVER ? Infinity : this.now + ticks * MS;
    while (!ready()) {
      if (this.now >= end || this.inIsr) return false;
      this.waitOn = on;
      this.waitUntil = end;
      this.woke = false;
      yield WAIT_SIGNAL;
    }
    return true;
  },

  // ---------- tasks

  xTaskCreate(fn, name, stack, arg, prio, handle, core = null) {
    if (fn === null) throw new SketchError('xTaskCreate() needs a function for the task');
    this.thisTask();
    const t = { name, prio, core: core === 0 || core === 1 ? core : null, ran: 0, note: 0, state: RUN, stack, ln: this.ln };
    const that = this;
    t.main = (function* () {
      yield* fn(arg);
      throw new SketchError(`the task "${name}" came to its end, which FreeRTOS doesn't allow — end it with vTaskDelete(NULL), or keep it in a for (;;) loop`);
    })();
    that.tasks.push(t);
    store(handle, t);
    this.yieldTask();
    return 1;
  },
  *vTaskDelete(t) {
    const me = this.thisTask();
    t ??= me;
    this.tasks = this.tasks.filter((x) => x !== t);
    if (t === me) yield GONE;
  },
  *vTaskSuspend(t) {
    const me = this.thisTask();
    t ??= me;
    t.off = true;
    if (t === me) {
      this.yieldTask();
      yield 0;
    }
  },
  vTaskResume(t) {
    this.thisTask();
    need(t, 'vTaskResume() needs the handle of a task').off = false;
    this.yieldTask();
    return 0;
  },
  *xTaskDelayUntil(last, period) {
    const next = last.a[last.i] + period;
    const until = this.bootAt + next * MS;
    last.a[last.i] = next;
    if (until <= this.now) return 0;
    yield* this.waitCycles(until - this.now);
    return 1;
  },
  xTaskGetCurrentTaskHandle() {
    return this.thisTask();
  },
  xTaskGetHandle(name) {
    return this.thisTask() && (this.tasks.find((t) => t.name === name) ?? null);
  },
  uxTaskGetNumberOfTasks() {
    return this.thisTask() && this.tasks.length + 5; // the system has some of its own
  },
  uxTaskGetStackHighWaterMark(t) {
    return Math.max(300, ((t ?? this.thisTask()).stack ?? 8192) - 900);
  },
  uxTaskPriorityGet(t) {
    return (t ?? this.thisTask()).prio;
  },
  vTaskPrioritySet(t, prio) {
    (t ?? this.thisTask()).prio = prio;
    this.yieldTask();
  },
  pcTaskGetName(t) {
    return (t ?? this.thisTask()).name;
  },
  eTaskGetState(t) {
    this.thisTask();
    if (!this.tasks.includes(t)) return 4; // eDeleted
    if (t.off) return 3;
    return t === this.task ? 0 : t.state === RUN ? 1 : 2;
  },
  xPortGetCoreID() {
    return this.task ? this.task.core ?? 0 : 1;
  },

  // ---------- notifications: a number that belongs to a task

  xTaskNotifyGive(t) {
    need(t, 'xTaskNotifyGive() needs the handle of a task').note++;
    t.noted = true;
    this.signal(t);
    return 1;
  },
  vTaskNotifyGiveFromISR(t, woken) {
    this.xTaskNotifyGive(t);
    store(woken, 1);
  },
  *ulTaskNotifyTake(clear, ticks) {
    const me = this.thisTask();
    if (!(yield* this.waitFor(me, ticks, () => me.note > 0))) return 0;
    const n = me.note;
    me.note = clear ? 0 : n - 1;
    me.noted = false;
    return n;
  },
  /** action: 0 none, 1 set bits, 2 add one, 3 overwrite, 4 only if there is no unread one */
  xTaskNotify(t, value, action) {
    need(t, 'xTaskNotify() needs the handle of a task');
    if (action === 4 && t.noted) return 0;
    if (action === 1) t.note = (t.note | value) >>> 0;
    else if (action === 2) t.note++;
    else if (action) t.note = value;
    t.noted = true;
    this.signal(t);
    return 1;
  },
  xTaskNotifyFromISR(t, value, action, woken) {
    store(woken, 1);
    return this.xTaskNotify(t, value, action);
  },
  *xTaskNotifyWait(clearBefore, clearAfter, value, ticks) {
    const me = this.thisTask();
    if (!me.noted) me.note = (me.note & ~clearBefore) >>> 0;
    const ok = yield* this.waitFor(me, ticks, () => me.noted);
    store(value, me.note);
    if (!ok) return 0;
    me.note = (me.note & ~clearAfter) >>> 0;
    me.noted = false;
    return 1;
  },

  // ---------- semaphores

  xSemaphoreCreateMutex: () => ({ count: 1, max: 1, owner: null, times: 0 }),
  xSemaphoreCreateBinary: () => ({ count: 0, max: 1 }),
  xSemaphoreCreateCounting: (max, count) => ({ count, max }),
  *xSemaphoreTake(s, ticks) {
    need(s, SEMAPHORE);
    if (!(yield* this.waitFor(s, ticks, () => s.count > 0))) return 0;
    s.count--;
    return 1;
  },
  xSemaphoreGive(s) {
    if (need(s, SEMAPHORE).count >= s.max) return 0;
    s.count++;
    this.signal(s);
    return 1;
  },
  xSemaphoreGiveFromISR(s, woken) {
    store(woken, 1);
    return this.xSemaphoreGive(s);
  },
  xSemaphoreTakeFromISR(s) {
    return need(s, SEMAPHORE).count > 0 ? (s.count--, 1) : 0;
  },
  /** The task that has a recursive mutex can take it again. */
  *xSemaphoreTakeRecursive(s, ticks) {
    const me = this.thisTask();
    if (need(s, SEMAPHORE).owner !== me) {
      if (!(yield* this.xSemaphoreTake(s, ticks))) return 0;
      s.owner = me;
    }
    s.times++;
    return 1;
  },
  xSemaphoreGiveRecursive(s) {
    if (need(s, SEMAPHORE).owner !== this.thisTask()) return 0;
    if (--s.times) return 1;
    s.owner = null;
    return this.xSemaphoreGive(s);
  },
  uxSemaphoreGetCount: (s) => need(s, SEMAPHORE).count,

  // ---------- queues

  xQueueCreate: (max, size) => ({ items: [], max, size }),
  *xQueueSend(q, p, ticks) {
    need(q, QUEUE);
    if (!(yield* this.waitFor(q, ticks, () => q.items.length < q.max))) return 0;
    q.items.push(save(this, p, q.size));
    this.signal(q);
    return 1;
  },
  *xQueueSendToFront(q, p, ticks) {
    need(q, QUEUE);
    if (!(yield* this.waitFor(q, ticks, () => q.items.length < q.max))) return 0;
    q.items.unshift(save(this, p, q.size));
    this.signal(q);
    return 1;
  },
  xQueueSendFromISR(q, p, woken) {
    if (need(q, QUEUE).items.length >= q.max) return 0;
    q.items.push(save(this, p, q.size));
    store(woken, 1);
    this.signal(q);
    return 1;
  },
  xQueueOverwrite(q, p) {
    need(q, QUEUE).items = [save(this, p, q.size)];
    this.signal(q);
    return 1;
  },
  *xQueueReceive(q, p, ticks) {
    need(q, QUEUE);
    if (!(yield* this.waitFor(q, ticks, () => q.items.length > 0))) return 0;
    load(this, p, q.items.shift(), q.size);
    this.signal(q);
    return 1;
  },
  *xQueuePeek(q, p, ticks) {
    need(q, QUEUE);
    if (!(yield* this.waitFor(q, ticks, () => q.items.length > 0))) return 0;
    load(this, p, q.items[0], q.size);
    return 1;
  },
  xQueueReceiveFromISR(q, p, woken) {
    if (!need(q, QUEUE).items.length) return 0;
    load(this, p, q.items.shift(), q.size);
    store(woken, 1);
    this.signal(q);
    return 1;
  },
  uxQueueMessagesWaiting: (q) => need(q, QUEUE).items.length,
  uxQueueSpacesAvailable: (q) => need(q, QUEUE).max - q.items.length,
  xQueueReset(q) {
    need(q, QUEUE).items = [];
    this.signal(q);
    return 1;
  },

  // ---------- event groups: bits that tasks wait for

  xEventGroupCreate: () => ({ bits: 0 }),
  xEventGroupSetBits(g, bits) {
    g.bits = (g.bits | bits) >>> 0;
    this.signal(g);
    return g.bits;
  },
  xEventGroupClearBits(g, bits) {
    const was = g.bits;
    g.bits = (g.bits & ~bits) >>> 0;
    return was;
  },
  xEventGroupGetBits: (g) => g.bits,
  *xEventGroupWaitBits(g, bits, clear, all, ticks) {
    const ready = () => (all ? (g.bits & bits) >>> 0 === bits >>> 0 : (g.bits & bits) !== 0);
    const ok = yield* this.waitFor(g, ticks, ready);
    const was = g.bits;
    if (ok && clear) g.bits = (g.bits & ~bits) >>> 0;
    return was;
  },

  // ---------- software timers

  xTimerCreate: (name, period, again, id, fn) => ({ name, period, again, id, fn, ev: null }),
  xTimerStart(t) {
    if (t.ev) t.ev.dead = true;
    t.ev = this.later(t.period * MS, () => {
      t.ev = null;
      if (t.again) this.xTimerStart(t);
      this.runIsr(() => t.fn(t));
    });
    return 1;
  },
  xTimerStop(t) {
    if (t.ev) t.ev.dead = true;
    t.ev = null;
    return 1;
  },
  xTimerChangePeriod(t, period) {
    t.period = period;
    return this.xTimerStart(t);
  },
  xTimerIsTimerActive: (t) => (t.ev ? 1 : 0),
  pvTimerGetTimerID: (t) => t.id,
};
