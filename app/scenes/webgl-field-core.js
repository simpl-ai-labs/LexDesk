// LexDesk WebGL2 Shared Core (R16F Dual-Field Morphing + Tileable FBM Noise + Host Bridge)
(function () {
  'use strict';

  const QS = new URLSearchParams(location.search);
  const WALL = QS.has('wallpaper');
  const PREVIEW = QS.has('preview');
  const STEP = 6;
  const MORPH_MS = 1500;

  const VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const GLSL_COMMON = `#version 300 es
precision highp float;
uniform sampler2D uNoise, uFA, uFB;
uniform vec2 uRes, uGrid;
uniform float uScale, uSeed, uStep, uMix, uTime;
out vec4 o;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ss(float a, float b, float x) {
  float d = b - a;
  float t = abs(d) < 1e-5 ? step(b, x) : clamp((x - a) / d, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec4 N(vec2 p, float scale) { return texture(uNoise, p / max(scale, 1.0) + uSeed * 0.013); }
float fieldS(sampler2D t, vec2 p) { return texture(t, (p / uStep + 0.5) / uGrid).r; }
float segSD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0)); }
vec2 worley(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), c = i + g;
    vec2 r = g + vec2(hash(c + uSeed), hash(c + uSeed + 17.3)) * 0.8 + 0.1 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d1), sqrt(d2));
}
vec3 gullSD(vec2 q, float span) {
  float body = (length((q - vec2(0.8, 0.0)) / vec2(6.2, 1.9)) - 1.0) * 1.9;
  float tail = max(abs(q.y) - 1.4 - (-q.x - 4.0) * 0.25, max(-q.x - 8.5, q.x + 4.0));
  float y = abs(q.y), reach = 15.0 * span;
  float u = clamp((y - 1.0) / max(reach, 0.5), 0.0, 1.0);
  float lead = 1.0 + 1.3 * sin(u * 3.14159) - 4.0 * u * u;
  float chord = mix(4.4, 1.3, u);
  float wing = max(max(q.x - lead, lead - chord - q.x), y - reach - 1.0);
  return vec3(min(body, tail), wing, u);
}
`;

  const GLSL_CLOUDS = `
uniform highp sampler2D uCirc;
uniform vec2 uCGrid;
uniform float uCellG, uEdge;
const int CIRC_K = 36;
float cloudDist(vec2 q, bool front, inout vec4 fc) {
  float sF = mix(fieldS(uFA, q), fieldS(uFB, q), uMix);
  float d = sF - uEdge + 57.0;
  ivec2 cell = ivec2(floor(q / uCellG)) + 4;
  if (cell.x < 0 || cell.y < 0 || float(cell.x) >= uCGrid.x || float(cell.y) >= uCGrid.y) return d;
  for (int k = 0; k < CIRC_K; k++) {
    vec4 c = texelFetch(uCirc, ivec2(cell.x * CIRC_K + k, cell.y), 0);
    if (c.z <= 0.0) break;
    float di = length(q - c.xy) - c.z;
    d = smin(d, di, 6.0);
    if (front && di < 0.0 && c.y > fc.y) fc = c;
  }
  return d;
}
float cloudDistSimple(vec2 q) { vec4 fc = vec4(0.0, -1e9, 0.0, 0.0); return cloudDist(q, false, fc); }
`;

  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  function toHalf(v) {
    f32[0] = v; const x = u32[0];
    const sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
    if (e <= 0) return sign;
    if (e >= 31) return sign | 0x7c00;
    return sign | (e << 10) | (m >>> 13);
  }
  function mulberry32(a) {
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  function createWebGLScene(cfg) {
    const cv = document.getElementById('art');
    const gl = cv ? cv.getContext('webgl2', { antialias: false, depth: false, stencil: false }) : null;
    const postLost = () => { if (WALL && window.chrome && window.chrome.webview) window.chrome.webview.postMessage('renderContextLost'); };
    if (!gl) { postLost(); return null; }
    cv.addEventListener('webglcontextlost', e => { if (cv.__disposing) return; e.preventDefault(); postLost(); }, false);

    window.cv = cv; window.gl = gl; window.WALL = WALL; window.PREVIEW = PREVIEW;
    window.__usesSceneEngine = true;
    window.TASKBAR = 48; window.GRID_X0 = 8; window.GRID_Y0 = 8; window.CELL_W = 76; window.CELL_H = 100;

    const defaults = Object.assign({ sigma: 82, warp: 30, adaptive: 1, brightness: 100, edge: 0, cover: 0.3, flow: 1.0 }, cfg.defaults || {});
    const P = Object.assign({}, defaults);
    let seed = ((Math.random() * 1e6) | 0) || 24680;
    let W = innerWidth, H = innerHeight, Gw = 2, Gh = 2;
    let NZ = null, noiseTex = null, ftex = [null, null], FA = null, FB = null, vao = null;
    const programs = [];
    let fromI = 0, toI = 0, morphT0 = -1e9, morphDur = MORPH_MS, curMix = 1;
    let paused = false, lowPower = false, rafScheduled = false, frameN = 0, lastT = 0, initialized = false;
    const T0 = performance.now();
    const icons = [], ripples = [];
    let pointer = { x: -999, y: -999, down: false, inside: false };
    let iconsSeen = !(WALL || PREVIEW);

    window.P = P; window.icons = icons; window.W = W; window.H = H; window.frameN = 0;
    window.mulberry32 = mulberry32;
    Object.defineProperty(window, 'seed', { get: () => seed });
    Object.defineProperty(window, 'FB', { get: () => FB });

    function hash2(x, y, k = 0) {
      let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((seed + k) | 0, 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    function vnoise(x, y, k = 0) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy, k), b = hash2(ix + 1, iy, k), c = hash2(ix, iy + 1, k), d = hash2(ix + 1, iy + 1, k);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }
    function fbm(x, y, k = 0) {
      let a = 0.5, s = 0;
      for (let i = 0; i < 4; i++) { s += a * vnoise(x, y, k + i * 7); x = x * 2.03 + 17.1; y = y * 2.03 + 17.1; a *= 0.5; }
      return s;
    }
    function tileNoise(x, y, px, py, k) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const m = (v, p) => ((v % p) + p) % p;
      const x0 = m(ix, px), x1 = m(ix + 1, px), y0 = m(iy, py), y1 = m(iy + 1, py);
      return hash2(x0, y0, k) * (1 - ux) * (1 - uy) + hash2(x1, y0, k) * ux * (1 - uy) + hash2(x0, y1, k) * (1 - ux) * uy + hash2(x1, y1, k) * ux * uy;
    }
    function buildNoiseTex() {
      const S = 256, d = new Uint8Array(S * S * 4);
      const chans = [[8, 16, 32, 64], [8, 16, 32, 64], [8, 16, 32], [16, 32, 64, 128]];
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S, idx = (y * S + x) * 4;
        for (let c = 0; c < 4; c++) {
          let s = 0, w = 0.5, tw = 0;
          for (let i = 0; i < chans[c].length; i++) { const p = chans[c][i]; s += w * tileNoise(u * p, v * p, p, p, 100 + c * 50 + i * 13); tw += w; w *= 0.5; }
          d[idx + c] = Math.min(Math.max((s / tw - 0.5) * 1.9 + 0.5, 0), 1) * 255;
        }
      }
      if (noiseTex) gl.deleteTexture(noiseTex);
      noiseTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    }

    function compileProgram(fs, vs = VS) {
      const mk = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram(), vsObj = mk(gl.VERTEX_SHADER, vs), fsObj = mk(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, vsObj); gl.attachShader(p, fsObj);
      gl.linkProgram(p);
      gl.detachShader(p, vsObj); gl.detachShader(p, fsObj);
      gl.deleteShader(vsObj); gl.deleteShader(fsObj);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      programs.push(p);
      const U = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); U[nm] = gl.getUniformLocation(p, nm); }
      return { p, U };
    }

    function buildCpuNoise() {
      const N = Gw * Gh;
      NZ = { wx: new Float32Array(N), wy: new Float32Array(N) };
      for (let gy = 0; gy < Gh; gy++) for (let gx = 0; gx < Gw; gx++) {
        const i = gy * Gw + gx, x = gx * STEP, y = gy * STEP;
        NZ.wx[i] = fbm(x * 0.0028, y * 0.0028, 1) - 0.47;
        NZ.wy[i] = fbm(x * 0.0028, y * 0.0028, 2) - 0.47;
      }
    }
    function allocField() {
      for (let i = 0; i < 2; i++) {
        if (ftex[i]) gl.deleteTexture(ftex[i]);
        ftex[i] = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, ftex[i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, Gw, Gh, 0, gl.RED, gl.HALF_FLOAT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
    }
    function computeField(rects) {
      const N = Gw * Gh, f1 = new Float32Array(N);
      const sig = Math.max(28, Number(P.sigma ?? 82)), is1 = 1 / (sig * sig);
      const wa = Number(P.warp ?? 0) * 2.2, wmax = wa * 0.5;
      for (const r of rects) {
        const R = 5.5 * sig + Math.max(r.hw, r.hh) * 0.5 + wmax;
        const gx0 = Math.max(0, Math.floor((r.cx - R) / STEP)), gx1 = Math.min(Gw - 1, Math.ceil((r.cx + R) / STEP));
        const gy0 = Math.max(0, Math.floor((r.cy - R) / STEP)), gy1 = Math.min(Gh - 1, Math.ceil((r.cy + R) / STEP));
        const chw = r.hw * 0.5, chh = r.hh * 0.5;
        for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
          const i = gy * Gw + gx;
          const qx = gx * STEP + NZ.wx[i] * wa, qy = gy * STEP + NZ.wy[i] * wa;
          let dx = Math.abs(qx - r.cx) - chw, dy = Math.abs(qy - r.cy) - chh;
          if (dx < 0) dx = 0; if (dy < 0) dy = 0;
          f1[i] += Math.exp(-(dx * dx + dy * dy) * is1);
        }
      }
      const c0 = Math.sqrt(-Math.log(0.35)), s = new Float32Array(N), fMin = Math.exp(-30);
      for (let i = 0; i < N; i++) {
        const g = Math.log(Math.max(f1[i], fMin));
        s[i] = sig * (Math.sqrt(Math.max(-g, 0)) - c0) - sig * 0.6 * Math.max(g, 0);
      }
      return { s };
    }
    function uploadField(i, Fd) {
      const d = new Uint16Array(Gw * Gh);
      for (let k = 0; k < d.length; k++) d[k] = toHalf(Fd.s[k]);
      gl.bindTexture(gl.TEXTURE_2D, ftex[i]);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, Gw, Gh, gl.RED, gl.HALF_FLOAT, d);
    }
    function sampleArr(a, x, y) {
      const fx = Math.min(Math.max(x / STEP, 0), Gw - 1.001), fy = Math.min(Math.max(y / STEP, 0), Gh - 1.001);
      const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, i = iy * Gw + ix;
      return (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + Gw] * (1 - tx) + a[i + Gw + 1] * tx) * ty;
    }
    window.sampleArr = sampleArr;
    const curS = (x, y) => FB ? sampleArr(FA.s, x, y) * (1 - curMix) + sampleArr(FB.s, x, y) * curMix : 999;
    const targetS = (x, y) => FB ? sampleArr(FB.s, x, y) : 999;
    window.curS = curS;

    const clouds = window.LexDeskCloudPacker
      ? window.LexDeskCloudPacker.create(gl, () => ({ W, H, P, FB, curMix, iconClouds: !!cfg.iconClouds, hash2, curS }))
      : null;

    const iconRects = () => (Number(P.adaptive) === 0 ? [] : icons.map(ic => ({ cx: ic.x + ic.w / 2, cy: ic.y + ic.h / 2, hw: ic.w / 2 - 4, hh: ic.h / 2 - 2 })));
    function commit(fromEmpty = false) {
      const nf = computeField(iconRects());
      const target = 1 - toI;
      if (fromEmpty || !FB || FA.s.length !== nf.s.length) {
        FA = computeField([]); uploadField(toI, FA);
      } else if (curMix < 0.999) {
        const snap = new Float32Array(FB.s.length);
        for (let k = 0; k < snap.length; k++) snap[k] = FA.s[k] * (1 - curMix) + FB.s[k] * curMix;
        FA = { s: snap }; uploadField(toI, FA);
      } else {
        FA = FB;
      }
      FB = nf; uploadField(target, FB);
      fromI = toI; toI = target;
      morphT0 = performance.now(); morphDur = fromEmpty ? 2200 : MORPH_MS; curMix = 0;
      if (clouds) clouds.invalidateMass();
      if (initialized && cfg.onFieldChanged) cfg.onFieldChanged(api, false);
    }
    function refresh() {
      FA = FB = computeField(iconRects());
      uploadField(toI, FB); fromI = toI; morphT0 = -1e9; curMix = 1;
      if (clouds) clouds.invalidateMass();
      if (initialized && cfg.onFieldChanged) cfg.onFieldChanged(api, true);
    }
    window.commit = () => commit(false);

    function bindBaseUniforms(pass, now) {
      const { p, U } = pass;
      gl.useProgram(p);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ftex[fromI]);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ftex[toI]);
      gl.uniform1i(U.uNoise, 0); gl.uniform1i(U.uFA, 1); gl.uniform1i(U.uFB, 2);
      gl.uniform2f(U.uRes, cv.width / cv._scale, cv.height / cv._scale);
      gl.uniform2f(U.uGrid, Gw, Gh);
      gl.uniform1f(U.uScale, cv._scale);
      gl.uniform1f(U.uSeed, (seed % 997) * 0.37);
      gl.uniform1f(U.uStep, STEP);
      gl.uniform1f(U.uMix, curMix);
      gl.uniform1f(U.uTime, (now - T0) / 1000);
      if (clouds) clouds.bindCloudUniforms(U, Number(P.edge ?? 0));
    }

    function addRipple(x, y, str = 1) { ripples.push({ x, y, t0: performance.now(), str }); if (ripples.length > 6) ripples.shift(); }
    window.addRipple = addRipple;
    function packRipples(now, buf) {
      buf.fill(0);
      ripples.forEach((r, i) => { const age = (now - r.t0) / 1000; if (i < 6 && age < 3.2) buf.set([r.x, r.y, age, r.str], i * 4); });
    }

    function resize() {
      W = innerWidth; H = innerHeight; window.W = W; window.H = H;
      const scale = PREVIEW ? 0.55 : Math.min(devicePixelRatio || 1, 2);
      const box = cv.getBoundingClientRect();
      cv.width = Math.max(1, Math.round((box.width || W) * scale));
      cv.height = Math.max(1, Math.round((box.height || H) * scale));
      cv._scale = scale;
      Gw = Math.ceil(W / STEP) + 2; Gh = Math.ceil(H / STEP) + 2;
      buildCpuNoise(); allocField(); refresh();
      if (initialized && cfg.onResize) cfg.onResize(api);
    }

    function drawGhosts() {
      let box = document.getElementById('ghosts');
      if (!box) { box = document.createElement('div'); box.id = 'ghosts'; box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;'; document.body.appendChild(box); }
      box.innerHTML = icons.map(ic => `<div style="position:absolute;left:${ic.x}px;top:${ic.y}px;width:${ic.w}px;height:${ic.h}px"><i style="position:absolute;left:50%;top:4px;width:44px;height:44px;margin-left:-22px;border-radius:9px;background:rgba(255,255,255,.88);box-shadow:2px 5px 8px rgba(20,35,55,.26)"></i><b style="position:absolute;left:14%;right:14%;top:56px;height:9px;border-radius:5px;background:rgba(255,255,255,.78)"></b></div>`).join('');
    }

    function ensureLoop() { if (!paused && !rafScheduled) { rafScheduled = true; requestAnimationFrame(loop); } }
    Object.defineProperty(window, 'paused', {
      configurable: true, get: () => paused,
      set: v => { const n = !!v; if (paused === n) return; paused = n; lastT = 0; window.dispatchEvent(new CustomEvent('deskland:pause', { detail: { paused } })); if (!paused) ensureLoop(); }
    });

    function draw(now) {
      const dt = lastT ? Math.min((now - lastT) / 1000, 0.1) : 0.033;
      lastT = now;
      if (morphT0 > 0) {
        const e = Math.min(Math.max((now - morphT0) / morphDur, 0), 1);
        curMix = e < 0.5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2;
      } else curMix = 1;
      cfg.render(api, now, (now - T0) / 1000, dt);
    }
    window.draw = draw;

    function loop(now) {
      rafScheduled = false;
      if (!paused) ensureLoop();
      if (now - lastT < (lowPower ? 48 : 31)) return;
      frameN++; window.frameN = frameN;
      if (typeof window.draw === 'function') window.draw(now); else draw(now);
    }

    function handleMessage(raw) {
      let m = raw; if (typeof raw === 'string') { try { m = JSON.parse(raw); } catch (e) { return; } }
      if (!m || !m.t) return;
      if (m.t === 'pause') { window.paused = PREVIEW ? false : !!m.v; if (paused && iconsSeen) { curMix = 1; morphT0 = -1e9; draw(performance.now()); } }
      else if (m.t === 'lowPower') lowPower = !!m.v;
      else if (m.t === 'settings') {
        const v = m.v || {};
        const seedChanged = typeof v.seed === 'number' && v.seed !== seed;
        let field = false, adaptiveChanged = false, other = false;
        for (const k in v) {
          if (k === 'seed') continue;
          if (P[k] !== v[k]) {
            P[k] = v[k];
            if (k === 'adaptive') adaptiveChanged = true;
            else if (k === 'sigma' || k === 'warp') field = true;
            else if (k !== 'brightness') other = true;
          }
        }
        if (v.brightness !== undefined) {
          const b = Math.max(30, Math.min(100, Number(v.brightness ?? 100)));
          document.documentElement.style.filter = b >= 99.5 ? '' : `brightness(${(b / 100).toFixed(2)})`;
        }
        if (seedChanged) {
          seed = v.seed; buildCpuNoise(); if (clouds) clouds.reset();
          if (iconsSeen) commit(true); else refresh();
          if (cfg.onReseed) cfg.onReseed(api);
        } else if (adaptiveChanged && FB) {
          commit(false);
        } else if (field && FB) {
          refresh();
        }
        if (other && cfg.onSettings) cfg.onSettings(api);
        if (paused) draw(performance.now());
      } else if (m.t === 'reset') {
        Object.assign(P, defaults); document.documentElement.style.filter = '';
        refresh(); if (cfg.onSettings) cfg.onSettings(api);
        if (paused) draw(performance.now());
      } else if (m.t === 'icons') {
        const k = devicePixelRatio || 1;
        icons.length = 0;
        if (m.vis && Array.isArray(m.r)) for (const [l, t, r, b] of m.r) icons.push({ x: l / k, y: t / k, w: (r - l) / k, h: (b - t) / k });
        if (PREVIEW) drawGhosts();
        const first = !iconsSeen; iconsSeen = true;
        commit(first);
        if (paused) { curMix = 1; morphT0 = -1e9; draw(performance.now()); }
      }
    }

    const api = {
      gl, cv, P, icons, ripples,
      get W() { return W; }, get H() { return H; }, get seed() { return seed; }, get pointer() { return pointer; },
      GLSL_COMMON, GLSL_CLOUDS, VS, compileProgram, bindBaseUniforms,
      hash2, vnoise, fbm, curS, targetS,
      stepClouds: (dt, n) => clouds && clouds.stepClouds(dt, n),
      uploadCircles: tSec => clouds && clouds.uploadCircles(tSec),
      addRipple, packRipples
    };

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buildNoiseTex();
    resize();
    if (!WALL && !PREVIEW) {
      for (let c = 0; c < 3; c++) for (let r = 0; r < 6; r++) icons.push({ x: 14 + c * 82, y: 14 + r * 102, w: 76, h: 92 });
      for (const [c, r] of [[8, 1], [9, 1], [8, 2], [13, 3], [14, 3], [14, 4]]) icons.push({ x: 14 + c * 82, y: 14 + r * 102, w: 76, h: 92 });
      drawGhosts(); refresh();
    }
    if (cfg.init) cfg.init(api);
    initialized = true;

    addEventListener('resize', resize);
    addEventListener('pagehide', () => {
      paused = true; cv.__disposing = true;
      try {
        if (noiseTex) gl.deleteTexture(noiseTex);
        if (ftex[0]) gl.deleteTexture(ftex[0]);
        if (ftex[1]) gl.deleteTexture(ftex[1]);
        programs.forEach(pr => gl.deleteProgram(pr));
        if (vao) gl.deleteVertexArray(vao);
        if (clouds && clouds.dispose) clouds.dispose();
        if (typeof window.disposeMaldivesPalms === 'function') window.disposeMaldivesPalms();
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch (e) {}
      cv.width = 1; cv.height = 1;
    });
    addEventListener('deskland:pointer', e => Object.assign(pointer, e.detail || {}));
    addEventListener('deskland:click', e => { const d = e.detail || {}; addRipple(d.x, d.y, 1.3); if (cfg.onClick) cfg.onClick(d.x, d.y, api); });
    cv.addEventListener('click', e => { if (!WALL) { addRipple(e.clientX, e.clientY, 1.3); if (cfg.onClick) cfg.onClick(e.clientX, e.clientY, api); } });

    if (PREVIEW) { addEventListener('message', ev => handleMessage(ev.data)); parent.postMessage(JSON.stringify({ t: 'ready' }), '*'); }
    else if (window.chrome && window.chrome.webview) { window.chrome.webview.addEventListener('message', ev => handleMessage(ev.data)); window.chrome.webview.postMessage('ready'); }
    else addEventListener('message', ev => handleMessage(ev.data));

    ensureLoop();
    return api;
  }

  window.LexDeskGL = { create: createWebGLScene, GLSL_COMMON, GLSL_CLOUDS, VS };
})();
