// Makes the recording a standard video file that editors and players accept.

/**
 * A 1920×1080, 30 frames a second version of a tab capture.
 * Where the browser can't do this, the capture is used as it is.
 * @returns {Promise<{ track: MediaStreamTrack, stop(): void }>}
 */
export async function steadyTrack(source) {
  const asItIs = { track: source, stop() {} };
  if (!window.MediaStreamTrackProcessor || !window.MediaStreamTrackGenerator || !window.OffscreenCanvas) return asItIs;
  let worker;
  let copy;
  try {
    copy = source.clone(); // if this fails, the capture itself is still untouched
    const { readable } = new MediaStreamTrackProcessor({ track: copy });
    const track = new MediaStreamTrackGenerator({ kind: 'video' });
    const { writable } = track;
    worker = new Worker(new URL('./steady-worker.js', import.meta.url), { type: 'module' });
    const ready = new Promise((resolve, reject) => {
      worker.onmessage = resolve;
      worker.onerror = (e) => reject(new Error(e.message || 'worker failed'));
      setTimeout(() => reject(new Error('no picture from the tab')), 4000);
    });
    worker.postMessage({ readable, writable }, [readable, writable]);
    await ready;
    return {
      track,
      stop() {
        copy.stop();
        track.stop();
        worker.terminate();
      },
    };
  } catch (err) {
    console.error(err);
    worker?.terminate();
    copy?.stop();
    return asItIs;
  }
}

/**
 * The browser records MP4 in hundreds of small pieces with no total length. This joins them into
 * one ordinary file, without touching the picture or sound. Returns the original if that fails.
 */
export async function wholeMp4(blob) {
  if (!blob.type.includes('mp4')) return blob;
  try {
    const { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, MP4 } = await import('mediabunny');
    const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const conversion = await Conversion.init({ input, output, showWarnings: false });
    if (conversion.discardedTracks.length) throw new Error('a track would be lost');
    await conversion.execute();
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } catch (err) {
    console.error(err);
    return blob;
  }
}
