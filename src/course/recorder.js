// Built-in recorder for Teach mode: a webcam column, and recording of this tab with the microphone.
// Everything stays in the browser; the video is saved to the teacher's computer.
import { h, modal, toast } from '../ui/dialogs.js';
import { createKeyer } from './chromakey.js';
import { HUSKY_ID, huskyAddress, openHusky } from './husky.js';
import { steadyTrack, wholeMp4 } from './video-file.js';

const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];

const reason = (err, what) => {
  if (err?.name === 'HuskyError') return err.message;
  if (err?.name === 'NotAllowedError') return `${what} was not allowed. Allow it in the browser and try again.`;
  if (err?.name === 'NotFoundError') return `No ${what.toLowerCase()} found.`;
  return `${what} failed: ${err?.message ?? err}`;
};

const stopTracks = (stream) => stream?.getTracks().forEach((t) => t.stop());

/**
 * @param fileName   name for the saved video, without extension
 * @param onCamera   called with true/false: whether the lesson should leave room for the teacher
 * @param onRecording called with (recording, paused); the controls must turn see-through and hide while it is (true, false)
 * @returns { camButton, recButton, buttons, toggleCamera(), toggleRecord(), togglePause() }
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
    makeRoom();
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

  // Which camera: the one picked under "More", or the browser's own choice if it isn't connected.
  const PICKED_KEY = 'uno-sim-camera-id';
  const SIZE = { width: { ideal: 1280 }, height: { ideal: 720 } };
  const HUSKY_KEY = 'uno-sim-husky'; // its address, as pasted by the teacher
  const openCamera = (id) => (id === HUSKY_ID ? connectHusky() : openWebcam(id));
  const openWebcam = (id) => navigator.mediaDevices.getUserMedia({ video: id ? { ...SIZE, deviceId: { exact: id } } : SIZE });

  // What each camera looks at, remembered by its name. Your face is mirrored and cut out from the
  // background. A real circuit is shown whole and the right way round, so its labels can be read.
  const CIRCUIT_KEY = 'uno-sim-camera-circuit';
  const readCircuit = () => {
    try {
      return JSON.parse(localStorage.getItem(CIRCUIT_KEY)) ?? {};
    } catch {
      return {};
    }
  };
  const cameraName = () => camera?.getVideoTracks()[0].label ?? '';
  const showsCircuit = () => !!camera && (readCircuit()[cameraName()] ?? /\bOBS\b|husky/i.test(cameraName()));

  function setAim(circuit) {
    wantRemoval = !circuit;
    document.body.classList.toggle('cam-circuit', circuit);
    aimButton.hidden = !camera;
    aimButton.textContent = circuit ? 'Camera shows: a circuit' : 'Camera shows: me';
  }

  function toggleAim() {
    if (!camera || cameraBusy) return;
    localStorage.setItem(CIRCUIT_KEY, JSON.stringify({ ...readCircuit(), [cameraName()]: !showsCircuit() }));
    cameraChanged();
  }

  function connectHusky() {
    toast('Connecting to the HuskyLens…');
    return openHusky(localStorage.getItem(HUSKY_KEY));
  }

  function askHusky() {
    const input = h('input');
    input.placeholder = 'http://192.168.1.5/';
    input.value = localStorage.getItem(HUSKY_KEY) ? `http://${localStorage.getItem(HUSKY_KEY)}/` : '';
    input.setAttribute('aria-label', 'HuskyLens link');
    input.setAttribute('autofocus', '');
    const go = h('button', 'btn primary', 'Connect');
    const form = h(
      'form',
      'husky-form',
      h('p', null, 'On the HuskyLens 2, open Video Streaming, turn on WebRTC Streaming and open any model. Then paste the link or address it shows.'),
      input,
      h('p', 'muted', 'The HuskyLens and this computer must be on the same network. If the browser asks to reach devices on your network, choose Allow.'),
      h('div', 'modal-actions', go),
    );
    form.onsubmit = (e) => {
      e.preventDefault();
      const address = huskyAddress(input.value);
      if (!address) return toast('That is not a HuskyLens link. It looks like http://192.168.1.5/', 'error', 5000);
      const changed = address !== localStorage.getItem(HUSKY_KEY);
      localStorage.setItem(HUSKY_KEY, address);
      box.close();
      listCameras();
      pickCamera(HUSKY_ID, changed);
    };
    const box = modal(form, { title: 'Use a HuskyLens', className: 'small' });
  }

  async function openPicked() {
    const id = localStorage.getItem(PICKED_KEY);
    if (id) {
      try {
        return await openCamera(id);
      } catch (err) {
        if (err?.name === 'NotAllowedError') throw err;
        if (id === HUSKY_ID) toast(reason(err), 'error', 8000);
      }
    }
    return openCamera();
  }

  async function showCamera(stream) {
    camera = stream;
    // Unplugged, or its program was closed. Stopping it ourselves doesn't come here.
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (camera !== stream) return;
      camera = null;
      cameraChanged();
      toast('The camera stopped. Check that it is connected, then turn it on again.', 'error', 5000);
    });
    video.srcObject = stream;
    await video.play().catch(() => {});
    await new Promise((r) => setTimeout(r, 700)); // let the exposure settle before looking for the backdrop
  }

  /** Changes to another camera. The one in use stays on until the new one has started. */
  async function pickCamera(id, again = false) {
    if (cameraBusy) return toast('A camera is still starting. Try again in a moment.');
    if (!again && camera?.getVideoTracks()[0].getSettings().deviceId === id) return;
    cameraBusy = true;
    try {
      const next = await openCamera(id);
      stopTracks(camera);
      await showCamera(next);
      localStorage.setItem(PICKED_KEY, id);
      localStorage.setItem(CAMERA_KEY, '1');
    } catch (err) {
      toast(reason(err, 'Camera'), 'error', 8000);
    }
    cameraBusy = false;
    cameraChanged();
  }

  /** The list under "More". Browsers give the names only once a camera has been allowed. */
  async function listCameras() {
    const all = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) ?? [];
    const found = all.filter((d) => d.kind === 'videoinput' && d.label);
    const husky = localStorage.getItem(HUSKY_KEY);
    if (husky) found.push({ label: 'HuskyLens', deviceId: HUSKY_ID });
    const now = camera?.getVideoTracks()[0].getSettings().deviceId;
    cameraList.replaceChildren(
      h('small', null, 'Choose a camera'),
      ...found.map((d) => {
        const b = button(d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, ''), () => pickCamera(d.deviceId));
        b.classList.toggle('primary', d.deviceId === now);
        b.setAttribute('aria-pressed', String(d.deviceId === now));
        return b;
      }),
      button(husky ? 'Change HuskyLens link…' : 'Add a HuskyLens by link…', askHusky),
    );
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', listCameras);

  async function toggleCamera() {
    if (cameraBusy) return;
    if (camera) {
      stopTracks(camera);
      camera = null;
    } else {
      cameraBusy = true;
      try {
        await showCamera(await openPicked());
      } catch (err) {
        toast(reason(err, 'Camera'), 'error', 5000);
      }
      cameraBusy = false;
    }
    cameraChanged();
  }

  function cameraChanged() {
    if (camera) setAim(showsCircuit());
    else aimButton.hidden = true;
    bubble.hidden = !camera;
    applyRemoval();
    camButton.classList.toggle('primary', !!camera);
    problem = '';
    misses = 0;
    makeRoom();
    listCameras();
  }

  // ---------------------------------------------------------------- Can the camera see you?

  // With the background removed, a covered camera or an empty chair shows nothing at all. Say so
  // before recording, and don't keep a third of the screen free for nobody.
  const note = h('div', 'cam-note');
  note.hidden = true;
  document.body.append(note);
  let problem = ''; // '' | 'black' | 'nobody'
  let misses = 0;
  const probe = h('canvas');
  probe.width = 32;
  probe.height = 18;
  const probeCtx = probe.getContext('2d', { willReadFrequently: true });
  const PROBLEMS = {
    black: ['The camera picture is black', 'Open the camera cover, or close other apps that use the camera.'],
    nobody: ['The camera can’t see you', 'Sit in front of the camera. If you are there, press X to show the normal picture.'],
  };

  function makeRoom() {
    note.hidden = !problem;
    if (problem) note.replaceChildren(h('b', null, PROBLEMS[problem][0]), h('span', null, PROBLEMS[problem][1]));
    onCamera?.(!!camera && !problem);
  }

  function pixels(source) {
    probeCtx.clearRect(0, 0, probe.width, probe.height);
    probeCtx.drawImage(source, 0, 0, probe.width, probe.height);
    return probeCtx.getImageData(0, 0, probe.width, probe.height).data;
  }

  function look() {
    let d = pixels(video);
    let bright = 0;
    for (let i = 0; i < d.length; i += 4) bright = Math.max(bright, d[i], d[i + 1], d[i + 2]);
    if (bright < 24) return 'black';
    if (!removed || !active) return '';
    if (active === keyer) keyer.draw(); // its picture can only be read right after drawing
    d = pixels(active === keyer ? keyed : cut);
    let person = 0;
    for (let i = 3; i < d.length; i += 4) person += d[i] / 255;
    return person / (d.length / 4) < (problem ? 0.03 : 0.015) ? 'nobody' : '';
  }

  setInterval(() => {
    if (!camera || cameraBusy || !video.videoWidth || document.hidden) return;
    const now = look();
    misses = now ? misses + 1 : 0;
    if (now === problem) return;
    // Coming back shows at once. Going away takes 3 seconds, and never moves the lesson in the middle of a take.
    if (now && (misses < 4 || (rec ?? starting))) return;
    problem = now;
    makeRoom();
  }, 750);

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
    // Everything goes through a limiter, so a loud word doesn't crackle. It also makes the sound
    // a little louder by itself, which helps a quiet microphone.
    const limiter = new DynamicsCompressorNode(audio, { threshold: -6, knee: 3, ratio: 20, attack: 0.002, release: 0.15 });
    const trim = new GainNode(audio, { gain: 0.95 });
    limiter.connect(trim).connect(out);
    voice.connect(limiter);
    if (screen.getAudioTracks().length) audio.createMediaStreamSource(new MediaStream(screen.getAudioTracks())).connect(limiter);

    onRecording?.(true, false); // the controls go now, so they aren't in the first second
    await countdown();
    if (screen.getVideoTracks()[0].readyState !== 'live') {
      onRecording?.(false, false);
      stopTracks(mic);
      audio.close();
      return;
    }

    const picture = await steadyTrack(screen.getVideoTracks()[0]);
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(new MediaStream([picture.track, ...out.stream.getAudioTracks()]), {
      mimeType,
      videoBitsPerSecond: 8_000_000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      picture.stop();
      save(chunks, recorder.mimeType || mimeType);
    };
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
    const box = h('div', 'rec-countdown', number, problem ? h('p', 'warn', `${PROBLEMS[problem][0]}: you won’t be in this video.`) : '', h('p', null, 'For the controls, move the mouse to the bottom edge.'), h('p', null, 'K  pause   ·   V  stop   ·   →  next   ·   1 2 3  slides, circuit, code'));
    document.body.append(box);
    for (const n of problem ? [6, 5, 4, 3, 2, 1] : [3, 2, 1]) {
      number.textContent = n;
      await new Promise((r) => setTimeout(r, 1000));
    }
    box.remove();
    await new Promise((r) => setTimeout(r, 150));
  }

  let saving = false;
  async function save(chunks, type) {
    if (!chunks.length) return toast('Nothing was recorded', 'error');
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
    saving = true;
    toast('Preparing your video…', 'warn', 3000);
    const file = await wholeMp4(new Blob(chunks, { type }));
    saving = false;
    const a = h('a');
    a.href = URL.createObjectURL(file);
    a.download = `${fileName}-${stamp}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    toast(`Saved ${a.download} to your downloads`, 'warn', 6000);
  }

  window.addEventListener('beforeunload', (e) => {
    if (rec || saving) e.preventDefault(); // leaving now would lose the take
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
  const aimButton = button('Camera shows: me', toggleAim);
  aimButton.title = 'Press to change between you and a real circuit';
  aimButton.hidden = true;
  const cameraList = h('div', 'cam-list');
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
  listCameras();

  return { camButton, recButton, buttons: [greenButton, aimButton, cameraList, pauseButton, level], toggleCamera: chooseCamera, startCamera, toggleRecord, togglePause, toggleGreen, adjustGreen };
}
