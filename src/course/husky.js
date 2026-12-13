// The HuskyLens 2 as a camera, straight from its own address, with no other program in between.
// With "WebRTC Streaming" on, it runs a Janus video server on port 8088 that answers any page.
// Video only: it sends no sound.

/** The camera id the recorder knows it by. */
export const HUSKY_ID = 'husky-link';
const STREAM = 99; // the HuskyLens's own number for its camera

const problem = (message) => Object.assign(new Error(message), { name: 'HuskyError' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What was pasted, as a plain address: "http://192.168.1.5/" or "192.168.1.5" → "192.168.1.5". '' if it isn't one. */
export function huskyAddress(text) {
  try {
    const url = new URL(/^\w+:\/\//.test(text.trim()) ? text.trim() : `http://${text.trim()}`);
    return /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) ? url.hostname : '';
  } catch {
    return '';
  }
}

/**
 * Connects and returns a stream that behaves like a webcam's: its track has a name and an id, stopping it
 * hangs up, and it says 'ended' if the HuskyLens goes away.
 */
export async function openHusky(address) {
  const server = `http://${address}:8088/janus`;
  // Lets the live (https) site reach a device on the same network; the browser asks the teacher first.
  const local = location.protocol === 'https:' ? { targetAddressSpace: 'local' } : {};
  const ask = async (url, body, ms = 8000) => {
    const post = body && { method: 'POST', body: JSON.stringify({ transaction: crypto.randomUUID(), ...body }) };
    const answer = await (await fetch(url, { ...local, ...post, signal: AbortSignal.timeout(ms) })).json();
    if (answer.janus === 'error') throw new Error(answer.error?.reason);
    return answer;
  };

  let session = '';
  let open = true;
  const pc = new RTCPeerConnection();
  const hangUp = () => {
    if (!open) return;
    open = false;
    pc.close();
    if (session) fetch(session, { ...local, method: 'POST', keepalive: true, body: JSON.stringify({ janus: 'destroy', transaction: 'bye' }) }).catch(() => {});
    window.removeEventListener('pagehide', hangUp);
  };
  window.addEventListener('pagehide', hangUp);

  try {
    let plugin;
    try {
      session = `${server}/${(await ask(server, { janus: 'create' }, 20000)).data.id}`; // time to answer the browser's question
      plugin = `${session}/${(await ask(session, { janus: 'attach', plugin: 'janus.plugin.streaming' })).data.id}`;
    } catch {
      throw problem(`The HuskyLens did not answer at ${address}. Check that WebRTC Streaming is on, that the address matches its screen, and that both are on the same network.`);
    }

    let track = null;
    let refused = '';
    pc.ontrack = (e) => {
      if (e.track.kind === 'video') track = e.track;
    };
    pc.onicecandidate = (e) => {
      if (open) ask(plugin, { janus: 'trickle', candidate: e.candidate?.toJSON() ?? { completed: true } }).catch(() => {});
    };

    const gone = () => {
      if (!open) return;
      hangUp();
      track?.dispatchEvent(new Event('ended'));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') gone();
    };

    // Janus's messages. Asking for them also keeps the session alive.
    (async () => {
      let fails = 0;
      while (open) {
        try {
          const m = await ask(`${session}?maxev=1&rid=${Date.now()}`, null, 40000);
          fails = 0;
          refused ||= m.plugindata?.data?.error ?? '';
          if (m.jsep) {
            await pc.setRemoteDescription(m.jsep);
            await pc.setLocalDescription();
            const { type, sdp } = pc.localDescription;
            await ask(plugin, { janus: 'message', body: { request: 'start' }, jsep: { type, sdp } });
          }
          if (m.janus === 'hangup' || m.janus === 'timeout') gone();
        } catch {
          if (++fails > 3) gone();
          await wait(1000);
        }
      }
    })();

    await ask(plugin, { janus: 'message', body: { request: 'watch', id: STREAM } });
    // A track is "muted" until its first picture arrives.
    for (const end = Date.now() + 20000; !(track && !track.muted && pc.connectionState === 'connected'); await wait(150)) {
      if (refused || !open || Date.now() > end) throw problem('The HuskyLens answered but sent no picture. Open any model on it, then try again.');
    }

    // Wi-Fi can stall for a few seconds. With nothing new for 10, it is gone.
    (async () => {
      let pictures = -1;
      let since = Date.now();
      while (open) {
        await wait(2000);
        if (!open) return;
        for (const s of (await pc.getStats()).values()) {
          if (s.type !== 'inbound-rtp' || s.framesReceived === pictures) continue;
          pictures = s.framesReceived;
          since = Date.now();
        }
        if (Date.now() - since > 10000) gone();
      }
    })();

    const stop = track.stop.bind(track);
    Object.defineProperties(track, {
      label: { value: 'HuskyLens' },
      getSettings: { value: () => ({ deviceId: HUSKY_ID }) },
      stop: { value: () => (stop(), hangUp()) },
    });
    return new MediaStream([track]);
  } catch (err) {
    hangUp();
    throw err;
  }
}
