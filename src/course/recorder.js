// Built-in recorder for Teach mode: a webcam bubble, and recording of this tab with the microphone.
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
 * @returns { buttons, toggleCamera(), toggleRecord(), togglePause() }
 */
export function createRecorder({ fileName, onCamera, onRecording }) {
  // ---------------------------------------------------------------- Webcam bubble

  const video = h('video');
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  const keyed = h('canvas', 'cam-key');
  const bubble = h('div', 'cam-bubble', video, keyed);
  bubble.title = 'Drag to move. Scroll to resize.';
  bubble.hidden = true;
  document.body.append(bubble);
  let camera = null;
  let cameraBusy = false;

  bubble.addEventListener('pointerdown', (e) => {
    const box = bubble.getBoundingClientRect();
    const dx = e.clientX - box.left;
    const dy = e.clientY - box.top;
    bubble.setPointerCapture(e.pointerId);
    const move = (ev) => {
      bubble.style.left = `${Math.max(0, Math.min(innerWidth - box.width, ev.clientX - dx))}px`;
      bubble.style.top = `${Math.max(0, Math.min(innerHeight - box.height, ev.clientY - dy))}px`;
      bubble.style.right = bubble.style.bottom = 'auto';
    };
    const up = () => {
      bubble.removeEventListener('pointermove', move);
      bubble.removeEventListener('pointerup', up);
    };
    bubble.addEventListener('pointermove', move);
    bubble.addEventListener('pointerup', up);
  });
  bubble.addEventListener('wheel', (e) => {
    e.preventDefault();
    const w = bubble.offsetWidth * (e.deltaY < 0 ? 1.08 : 0.92);
    bubble.style.width = `${Math.max(160, Math.min(innerWidth * 0.6, innerHeight * 0.9, w))}px`;
  });

  /** Back to the default size and corner (they differ for slides and for the simulator). */
  function resetBubble() {
    for (const k of ['left', 'top', 'right', 'bottom', 'width']) bubble.style[k] = '';
  }

  // Green screen: the picture is drawn through a filter that makes the green transparent.
  const GREEN_KEY = 'uno-sim-greenscreen';
  let keyer = null;
  let green = false;
  const wantGreen = () => localStorage.getItem(GREEN_KEY) === '1';

  function applyGreen() {
    green = !!camera && wantGreen();
    if (green) {
      keyer ??= createKeyer(video, keyed);
      if (!keyer) {
        green = false;
        toast('Green screen needs a browser with WebGL', 'error', 4000);
      } else {
        const found = keyer.start();
        window.__keyKind = found; // for tests
        if (!found) toast('Could not find a plain background in the corners of the picture, so a standard green is used', 'warn', 5000);
      }
    } else keyer?.stop();
    bubble.classList.toggle('keyed', green);
    greenButton.classList.toggle('primary', green);
    greenButton.textContent = green ? 'Background: removed (X)' : 'Remove background (X)';
  }

  function toggleGreen() {
    localStorage.setItem(GREEN_KEY, wantGreen() ? '0' : '1');
    if (!camera) toast(wantGreen() ? 'Background removal will be on when the camera starts' : 'Background removal off');
    applyGreen();
  }

  /** [ and ] : remove less or more of the green. */
  function adjustGreen(by) {
    if (!keyer || !green) return;
    toast(`Background removal strength ${Math.round((keyer.setTolerance(keyer.tolerance + by) / 0.4) * 100)}%`);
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
      } catch (err) {
        toast(reason(err, 'Camera'), 'error', 5000);
      }
      cameraBusy = false;
    }
    bubble.hidden = !camera;
    applyGreen();
    camButton.classList.toggle('primary', !!camera);
    onCamera?.(!!camera);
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

    await countdown();
    if (screen.getVideoTracks()[0].readyState !== 'live') {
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

  function togglePause() {
    if (!rec) return;
    if (rec.recorder.state === 'recording') {
      rec.recorder.pause();
      rec.pausedAt = Date.now();
    } else {
      rec.recorder.resume();
      rec.pausedFor += Date.now() - rec.pausedAt;
      rec.pausedAt = 0;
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
    const box = h('div', 'rec-countdown');
    document.body.append(box);
    for (const n of [3, 2, 1]) {
      box.textContent = n;
      await new Promise((r) => setTimeout(r, 700));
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
  const camButton = button('Camera (C)', toggleCamera);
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
    onRecording?.(!!rec);
  }
  update();

  return { camButton, buttons: [greenButton, recButton, pauseButton, level], toggleCamera, toggleRecord, togglePause, resetBubble, toggleGreen, adjustGreen };
}
