// Turns the tab capture into an ordinary video: always 1920×1080, always 30 frames a second.
// The tab has the shape of the browser window and only sends a picture when something changes,
// which video editors don't like. Runs in a worker so a busy page doesn't make it stutter.
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

onmessage = async ({ data: { readable, writable } }) => {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d', { alpha: false });
  const writer = writable.getWriter();
  const reader = readable.getReader();
  let started = 0;
  let sent = -1;
  let busy = false;

  function draw(frame) {
    const { displayWidth: w, displayHeight: h } = frame;
    const scale = Math.min(WIDTH / w, HEIGHT / h);
    const dw = Math.round(w * scale);
    const dh = Math.round(h * scale);
    const x = Math.floor((WIDTH - dw) / 2);
    const y = Math.floor((HEIGHT - dh) / 2);
    ctx.drawImage(frame, x, y, dw, dh);
    // A window of another shape leaves a strip on two sides: carry the picture on into it.
    // Taken a little way in, because a running simulation has a thin green line around it.
    const IN = 8;
    if (x > 0) {
      ctx.drawImage(frame, IN, 0, 2, h, 0, 0, x, HEIGHT);
      ctx.drawImage(frame, w - IN - 2, 0, 2, h, x + dw, 0, WIDTH - x - dw, HEIGHT);
    }
    if (y > 0) {
      ctx.drawImage(frame, 0, IN, w, 2, 0, 0, WIDTH, y);
      ctx.drawImage(frame, 0, h - IN - 2, w, 2, 0, y + dh, WIDTH, HEIGHT - y - dh);
    }
  }

  async function tick() {
    const n = Math.floor(((performance.now() - started) * FPS) / 1000);
    if (busy || n <= sent) return;
    sent = n;
    busy = true;
    const frame = new VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    try {
      await writer.write(frame);
    } catch {
      frame.close();
      clearInterval(timer);
    }
    busy = false;
  }

  let timer = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    draw(value);
    value.close();
    if (!timer) {
      started = performance.now();
      timer = setInterval(tick, 8);
      postMessage('ready');
    }
  }
  clearInterval(timer);
  writer.close().catch(() => {});
};
