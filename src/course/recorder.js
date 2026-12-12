// Built-in recorder for Teach mode: a webcam column, and recording of this tab with the microphone.
// Everything stays in the browser; the video is saved to the teacher's computer.
import { h, toast } from '../ui/dialogs.js';
import { createKeyer } from './chromakey.js';

const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];

const reason = (err, what) =>
  err?.name === 'NotAllowedError'
    ? `${what} was not allowed. Allow it in the browser and try again.`
    : err?.name === 'NotFoundError'
      ? `No ${what.toLowerCase()} found.`
      : `${what} failed: ${err?.message ?? err}`;

const stopTracks = (stream) => stream?.getTracks().forEach((t) => t.stop());

/**
 * @param fileName   name for the saved video, without extension
 * @param onCamera   called with true/false when the webcam bubble appears or goes
 * @param onRecording called with (recording, paused); the controls must turn see-through and hide while it is (true, false)
 * @returns { buttons, toggleCamera(), toggleRecord(), togglePause() }
 */
export function createRecorder({ fileName, onCamera, onRecording }) {
  // ---------------------------------------------------------------- Webcam bubble

  const video = h('video');
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  const keyed = h('canvas', 'cam-key');
  const cut = h('canvas', 'cam-key'); // the person, found by the segmenter
  const bubble = h('div', 'cam-bubble', video, keyed, cut);
  bubble.hidden = true;
  document.body.append(bubble);
  let camera = null;
  let cameraBusy = false;

  // Background removal. A coloured screen is filtered by its colour (cleanest edges); anything
  // else (a white wall, a room) goes to the segmenter, which finds the person.
  let wantRemoval = true; // every visit starts with the background removed; X turns it off for now
  let keyer = null;
  let segmenter = null; // a promise once asked for
  let active = null; // the filter in use: keyer or segmenter
  let removed = false;
  let turn = 0; // so a slow load can't undo a later choice

  function show(canvas) {
    removed = !!canvas;
    keyed.hidden = canvas !== keyed;
    cut.hidden = canvas !== cut;
    bubble.classList.toggle('keyed', removed);
    document.body.classList.toggle('cutout', removed);
    greenButton.classList.toggle('primary', removed);
    greenButton.textContent = removed ? 'Background: removed (X)' : 'Remove background (X)';
    onCamera?.(!!camera);
  }

  async function applyRemoval() {
    const mine = ++turn;
    active?.stop();
    active = null;
    if (!camera || !wantRemoval) return show(null);

    keyer ??= createKeyer(video, keyed);
    if (keyer?.start()) {
      active = keyer;
      return show(keyed);
    }
    keyer?.stop();
    try {
      segmenter ??= import('./segment.js').then((m) => m.createSegmenter(video, cut));
      const found = await segmenter;
      if (mine !== turn) return;
      active = found;
      found.start();
      show(cut);
    } catch (err) {
      segmenter = null;
      console.error(err);
      if (mine !== turn) return;
      show(null);
      toast('Background removal could not start, so the normal picture is shown', 'error', 5000);
    }
  }

  function toggleGreen() {
    wantRemoval = !(camera ? removed : wantRemoval);
    if (!camera) toast(wantRemoval ? 'Background removal will be on when the camera starts' : 'Background removal off');
    applyRemoval();
  }

  /** [ and ] : keep more of the picture, or cut closer. */
  function adjustGreen(by) {
    if (!active) return;
    if (active === keyer) keyer.setTolerance(keyer.tolerance + by);
    else active.adjust(by * 2.5);
    toast(by > 0 ? 'Removing more' : 'Removing less');
  }

  async function toggleCamera() {
    if (cameraBusy) return;
    if (camera) {
      stopTracks(camera);
      camera = null;
    } else {
      cameraBusy = true;
      try {
        camera = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
        video.srcObject = camera;
        await video.play().catch(() => {});
        await new Promise((r) => setTimeout(r, 700)); // let the exposure settle before looking for the backdrop
      } catch (err) {
        toast(reason(err, 'Camera'), 'error', 5000);
      }
      cameraBusy = false;
    }
    bubble.hidden = !camera;
    applyRemoval();
    camButton.classList.toggle('primary', !!camera);
    onCamera?.(!!camera);
  }

  const CAMERA_KEY = 'uno-sim-camera';

  /** The teacher's own choice, remembered for next time. */
  async function chooseCamera() {
    if (cameraBusy) return;
    await toggleCamera();
    localStorage.setItem(CAMERA_KEY, camera ? '1' : '0');
  }

  function startCamera() {
    if (!camera && !cameraBusy && localStorage.getItem(CAMERA_KEY) !== '0') toggleCamera();
  }

  // ---------------------------------------------------------------- Recording

  let rec = null; // { recorder, screen, mic, audio, chunks, started, pausedFor, pausedAt, timer, meter }
  let starting = false;

  async function startRecording() {
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
      return toast('Screen recording needs Chrome or Edge on a computer', 'error', 5000);
    }
    let screen;
    let mic;
    try {
      // Asked first: browsers only allow it straight after a click or key press.
      screen = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, displaySurface: 'browser', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: true, // the buzzer, if the teacher shares tab audio
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
      });
    } catch (err) {
      return toast(reason(err, 'Screen recording'), 'error', 5000);
    }
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      stopTracks(screen);
      return toast(reason(err, 'Microphone'), 'error', 5000);
    }

    // Mix the microphone with the tab's sound, and watch the microphone level.
    const audio = new AudioContext();
    await audio.resume();
    const out = audio.createMediaStreamDestination();
    const voice = audio.createMediaStreamSource(mic);
    const analyser = audio.createAnalyser();
    analyser.fftSize = 512;
    voice.connect(analyser);
    voice.connect(out);
    if (screen.getAudioTracks().length) audio.createMediaStreamSource(new MediaStream(screen.getAudioTracks())).connect(out);

    onRecording?.(true, false); // the controls go now, so they aren't in the first second
    await countdown();
    if (screen.getVideoTracks()[0].readyState !== 'live') {
      onRecording?.(false, false);
      stopTracks(mic);
      audio.close();
      return;
    }

    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(new MediaStream([...screen.getVideoTracks(), ...out.stream.getAudioTracks()]), {
      mimeType,
      videoBitsPerSecond: 8_000_000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => save(chunks, recorder.mimeType || mimeType);
    screen.getVideoTracks()[0].addEventListener('ended', stopRecording); // the browser's "Stop sharing"

    const samples = new Uint8Array(analyser.fftSize);
    const meter = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v - 128));
      level.firstChild.style.width = `${Math.min(100, (peak / 64) * 100)}%`;
    }, 100);

    rec = { recorder, screen, mic, audio, meter, started: Date.now(), pausedFor: 0, pausedAt: 0, title: document.title };
    rec.timer = setInterval(update, 500);
    recorder.start(1000);
    update();
  }

  function stopRecording() {
    if (!rec) return;
    const r = rec;
    rec = null;
    if (r.recorder.state !== 'inactive') r.recorder.stop();
    clearInterval(r.timer);
    clearInterval(r.meter);
    stopTracks(r.screen);
    stopTracks(r.mic);
    r.audio.close();
    document.title = r.title;
    update();
  }

  async function togglePause() {
    if (!rec || rec.resuming) return;
    if (rec.recorder.state === 'recording') {
      rec.recorder.pause();
      rec.pausedAt = Date.now();
    } else {
      // Hide the controls first, and give the screen a moment to show it.
      const r = rec;
      r.resuming = true;
      onRecording?.(true, false);
      await new Promise((done) => setTimeout(done, 250));
      r.resuming = false;
      if (rec !== r) return; // stopped meanwhile
      r.recorder.resume();
      r.pausedFor += Date.now() - r.pausedAt;
      r.pausedAt = 0;
    }
    update();
  }

  async function toggleRecord() {
    if (rec) return stopRecording();
    if (starting) return;
    starting = true;
    try {
      await startRecording();
    } finally {
      starting = false;
    }
  }

  /** 3, 2, 1 on screen before the recording begins, so it isn't part of the video. */
  async function countdown() {
    const number = h('b');
    const box = h('div', 'rec-countdown', number, h('p', null, 'For the controls, move the mouse to the bottom edge.'), h('p', null, 'K  pause   ·   V  stop   ·   →  next   ·   1 2 3  slides, circuit, code'));
    document.body.append(box);
    for (const n of [3, 2, 1]) {
      number.textContent = n;
      await new Promise((r) => setTimeout(r, 1000));
    }
    box.remove();
    await new Promise((r) => setTimeout(r, 150));
  }

  function save(chunks, type) {
    if (!chunks.length) return toast('Nothing was recorded', 'error');
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
    const a = h('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type }));
    a.download = `${fileName}-${stamp}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    toast(`Saved ${a.download} to your downloads`, 'warn', 6000);
  }

  window.addEventListener('beforeunload', (e) => {
    if (rec) e.preventDefault(); // leaving now would lose the take
  });

  // ---------------------------------------------------------------- Controls

  const button = (text, onClick) => {
    const b = h('button', 'btn small', text);
    b.onclick = () => {
      b.blur();
      onClick();
    };
    return b;
  };
  const camButton = button('Camera (C)', chooseCamera);
  const recButton = button('● Record (V)', toggleRecord);
  const greenButton = button('Remove background (X)', toggleGreen);
  const pauseButton = button('Pause (K)', togglePause);
  const level = h('span', 'mic-level', h('i'));
  level.title = 'Microphone level';

  // The tab title shows the state too: it isn't part of a tab recording.
  function update() {
    const paused = rec?.recorder.state === 'paused';
    const seconds = rec ? Math.floor(((paused ? rec.pausedAt : Date.now()) - rec.started - rec.pausedFor) / 1000) : 0;
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    recButton.textContent = rec ? `■ Stop ${time}` : '● Record (V)';
    recButton.classList.toggle('recording', !!rec);
    pauseButton.textContent = paused ? 'Resume (K)' : 'Pause (K)';
    pauseButton.hidden = level.hidden = !rec;
    if (rec) document.title = `${paused ? '❚❚' : '●'} ${time} ${rec.title}`;
    if (!rec?.resuming) onRecording?.(!!rec, paused);
  }
  update();

  return { camButton, buttons: [greenButton, recButton, pauseButton, level], toggleCamera: chooseCamera, startCamera, toggleRecord, togglePause, toggleGreen, adjustGreen };
}
