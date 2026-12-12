// Background removal without a screen: Google's MediaPipe selfie segmenter finds the person in
// each frame. It runs in the browser (no video leaves the computer) and is only downloaded when
// Teach mode needs it.
import { ImageSegmenter } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

// The wasm files are named directly (not by folder), so the bundler serves them.
const MODEL = `${import.meta.env.BASE_URL}mediapipe/selfie_segmenter.tflite`;
const WIDTH = 512; // the frame is searched at this width: the model is small, and this keeps it fast

/** Draws the person in `video` (and nothing else) into `canvas`. */
export async function createSegmenter(video, canvas) {
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  const fileset = { wasmLoaderPath, wasmBinaryPath };
  const segmenter = await ImageSegmenter.createFromOptions(fileset, options('GPU')).catch(() =>
    ImageSegmenter.createFromOptions(fileset, options('CPU')),
  );

  const small = document.createElement('canvas');
  const mask = document.createElement('canvas');
  const out = canvas.getContext('2d');
  let image = null;
  let running = false;
  let lastTime = -1;
  let stamp = 0; // must grow with every frame
  let threshold = 0.5; // how sure the model must be that a pixel is the person

  function draw() {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || video.currentTime === lastTime) return;
    lastTime = video.currentTime;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      small.width = WIDTH;
      small.height = Math.round((WIDTH * h) / w);
    }
    small.getContext('2d').drawImage(video, 0, 0, small.width, small.height);
    segmenter.segmentForVideo(small, (stamp = Math.max(stamp + 1, performance.now())), (result) => {
      const m = result.confidenceMasks.at(-1); // the person (the last mask, whether or not there is one for the background)
      const values = m.getAsFloat32Array();
      if (!image || image.width !== m.width || image.height !== m.height) {
        mask.width = m.width;
        mask.height = m.height;
        image = new ImageData(m.width, m.height);
      }
      // A short ramp around the threshold gives a soft edge.
      for (let i = 0; i < values.length; i++) image.data[i * 4 + 3] = (values[i] - threshold + 0.15) * 850;
      mask.getContext('2d').putImageData(image, 0, 0);
      out.globalCompositeOperation = 'copy';
      out.drawImage(mask, 0, 0, w, h);
      out.globalCompositeOperation = 'source-in';
      out.drawImage(video, 0, 0, w, h);
    });
  }

  function loop() {
    if (!running) return;
    // One bad frame must not end it: the teacher would be gone for the rest of the video.
    try {
      draw();
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(loop);
  }

  return {
    start() {
      if (running) return;
      running = true;
      lastTime = -1;
      loop();
    },
    stop() {
      running = false;
    },
    /** Raise to cut closer to the person, lower to keep more. */
    adjust(by) {
      threshold = Math.max(0.2, Math.min(0.85, threshold + by));
      return threshold;
    },
  };
}
