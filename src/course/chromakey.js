// Green (or other coloured) screen removal for the webcam, on the graphics card so it keeps up
// at full frame rate. Pixels close to the key colour (compared by hue and saturation, not
// brightness, so shadows on the screen still count) become transparent; leftover green on the
// edges is toned down.

const VERTEX = `attribute vec2 p; varying vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENT = `precision mediump float;
varying vec2 uv;
uniform sampler2D tex;
uniform vec3 key;
uniform float tolerance;
uniform float spill; // 1 to tone down green on the edges
const float SOFT = 0.1;
vec2 chroma(vec3 c) { return vec2(-0.169 * c.r - 0.331 * c.g + 0.5 * c.b, 0.5 * c.r - 0.419 * c.g - 0.081 * c.b); }
void main() {
  vec3 c = texture2D(tex, uv).rgb;
  float alpha = smoothstep(tolerance, tolerance + SOFT, distance(chroma(c), chroma(key)));
  if (spill > 0.5) {
    // Green spill: on kept pixels, green can't exceed red and blue by much.
    float limit = max(c.r, c.b);
    c.g = c.g > limit ? mix(c.g, limit, 0.8) : c.g;
  }
  gl_FragColor = vec4(c * alpha, alpha);
}`;

const DEFAULT_KEY = [0, 0.69, 0.25];
const DEFAULT_TOLERANCE = 0.15;

/** Works on the pixels of `video`, drawing into `canvas`. Returns null if WebGL isn't available. */
export function createKeyer(video, canvas) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true });
  if (!gl) return null;
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const uKey = gl.getUniformLocation(program, 'key');
  const uTol = gl.getUniformLocation(program, 'tolerance');
  const uSpill = gl.getUniformLocation(program, 'spill');

  let running = false;
  let key = DEFAULT_KEY;
  let kind = 'green'; // 'green' | 'colour'
  let tolerance = DEFAULT_TOLERANCE;

  function draw() {
    if (!video.videoWidth) return;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.uniform3fv(uKey, key);
    gl.uniform1f(uTol, tolerance);
    gl.uniform1f(uSpill, kind === 'green' ? 1 : 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  const next = (fn) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(fn) : requestAnimationFrame(fn));
  function loop() {
    if (!running) return;
    draw();
    next(loop);
  }

  /**
   * The screen: the colour found in the four corners of the picture, if they agree.
   * Returns { color, kind } or null.
   */
  function sample() {
    if (!video.videoWidth) return null;
    const n = 16; // a small copy of the picture is enough
    const c = document.createElement('canvas');
    c.width = c.height = n * 4;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, c.width, c.height);
    const patches = [[0, 0], [n * 3, 0], [0, n * 3], [n * 3, n * 3]].map(([x, y]) => {
      const d = ctx.getImageData(x, y, n, n).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
      return sum.map((v) => v / (d.length / 4) / 255);
    });
    const mid = (k) => patches.map((p) => p[k]).sort((a, b) => a - b).slice(1, 3).reduce((a, b) => a + b) / 2;
    const color = [mid(0), mid(1), mid(2)];
    // Three of the four corners must be close to it: otherwise the person or the room is in the corners.
    const close = patches.filter((p) => Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 0.18).length;
    if (close < 3) return null;
    const [r, g, b] = color;
    if (g > r * 1.25 && g > b * 1.25) return { color, kind: 'green' };
    return Math.max(r, g, b) - Math.min(r, g, b) > 0.25 ? { color, kind: 'colour' } : null;
  }

  return {
    draw,
    /** Starts drawing; looks for the screen in the corners. Returns 'green', 'colour', or null if there is no coloured screen. */
    start() {
      const found = sample();
      if (!found) return null;
      key = found.color;
      kind = found.kind;
      if (!running) {
        running = true;
        loop();
      }
      return kind;
    },
    stop() {
      running = false;
    },
    setTolerance(v) {
      tolerance = Math.max(0.03, Math.min(0.4, v));
      return tolerance;
    },
    get tolerance() {
      return tolerance;
    },
    /** For tests: the current key colour and kind. */
    get key() {
      return key;
    },
    get kind() {
      return kind;
    },
  };
}
