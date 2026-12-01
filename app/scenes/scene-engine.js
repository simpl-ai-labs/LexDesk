// LexDesk Unified Adaptive Scene Engine (Canvas 2D + SDF Icon Field + Privacy Share Export)
(function () {
  'use strict';

  const QS = new URLSearchParams(location.search);
  const WALL = QS.has('wallpaper');
  const PREVIEW = QS.has('preview');
  const STEP = 8;
  const MORPH_MS = 1400;

  function createEngine(config) {
    const cv = document.getElementById('art');
    const ctx = cv.getContext('2d');
    window.cv = cv;
    window.WALL = WALL;
    window.__usesSceneEngine = true;
    window.TASKBAR = 48;
    window.GRID_X0 = 8; window.GRID_Y0 = 8; window.CELL_W = 76; window.CELL_H = 100;

    const defaults = Object.assign({ sigma: 82, warp: 28, adaptive: 1, brightness: 100 }, config.defaults || {});
    const P = Object.assign({}, defaults);
    let seed = ((Math.random() * 1e6) | 0) || 12345;
    let W = innerWidth, H = innerHeight, dpr = window.devicePixelRatio || 1;
    let Gw = 1, Gh = 1, noiseX = null, noiseY = null, fieldA = null, fieldB = null;
    let morphT0 = -1e9, curMix = 1;
    let paused = false, lowPower = false, rafScheduled = false, frameN = 0, lastTick = 0;
    let icons = [];
    let worldOffset = { x: 0, y: 0, multi: false };
    let pointer = { x: -999, y: -999, down: false, inside: false };
    const ripples = [];

    function ensureLoop() {
      if (!paused && !rafScheduled) {
        rafScheduled = true;
        requestAnimationFrame(loop);
      }
    }

    window.icons = icons;
    window.W = W; window.H = H;
    Object.defineProperty(window, 'paused', {
      configurable: true,
      get() { return paused; },
      set(v) {
        const next = !!v;
        if (paused === next) return;
        paused = next;
        window.dispatchEvent(new CustomEvent('deskland:pause', { detail: { paused } }));
        if (!paused) ensureLoop();
      }
    });
    window.frameN = 0;
    window.settled = () => (performance.now() - morphT0) > MORPH_MS;

    function hash2(x, y, k) {
      let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((seed + (k || 0)) | 0, 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    function vnoise(x, y, k) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy, k), b = hash2(ix + 1, iy, k), c = hash2(ix, iy + 1, k), d = hash2(ix + 1, iy + 1, k);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }

    function fbm(x, y, k) {
      let a = 0.5, s = 0;
      for (let i = 0; i < 4; i++) {
        s += a * vnoise(x, y, (k || 0) + i * 7);
        x = x * 2.02 + 13.7; y = y * 2.02 + 13.7; a *= 0.5;
      }
      return s;
    }

    function buildNoiseGrid() {
      Gw = Math.max(2, Math.ceil(W / STEP) + 2);
      Gh = Math.max(2, Math.ceil(H / STEP) + 2);
      const N = Gw * Gh;
      noiseX = new Float32Array(N);
      noiseY = new Float32Array(N);
      for (let gy = 0; gy < Gh; gy++) {
        for (let gx = 0; gx < Gw; gx++) {
          const idx = gy * Gw + gx;
          const wx = (gx * STEP + worldOffset.x) * 0.003;
          const wy = (gy * STEP + worldOffset.y) * 0.003;
          noiseX[idx] = fbm(wx, wy, 1) - 0.48;
          noiseY[idx] = fbm(wx, wy, 2) - 0.48;
        }
      }
    }

    function computeField() {
      const N = Gw * Gh;
      const out = new Float32Array(N);
      const sig = Math.max(24, Number(P.sigma) || 82);
      if (Number(P.adaptive) === 0 || !icons.length) {
        out.fill(sig * 3.5);
        return out;
      }
      const f1 = new Float32Array(N);
      const is1 = 1 / (sig * sig);
      const wa = (Number(P.warp) || 0) * 2.1;
      for (let k = 0; k < icons.length; k++) {
        const ic = icons[k];
        const cx = ic.x + ic.w * 0.5, cy = ic.y + ic.h * 0.5;
        const chw = ic.w * 0.28, chh = ic.h * 0.28;
        const R = 4.6 * sig + Math.max(ic.w, ic.h) * 0.5 + wa * 0.6;
        const gx0 = Math.max(0, Math.floor((cx - R) / STEP));
        const gx1 = Math.min(Gw - 1, Math.ceil((cx + R) / STEP));
        const gy0 = Math.max(0, Math.floor((cy - R) / STEP));
        const gy1 = Math.min(Gh - 1, Math.ceil((cy + R) / STEP));
        for (let gy = gy0; gy <= gy1; gy++) {
          for (let gx = gx0; gx <= gx1; gx++) {
            const idx = gy * Gw + gx;
            const qx = gx * STEP + noiseX[idx] * wa;
            const qy = gy * STEP + noiseY[idx] * wa;
            let dx = Math.abs(qx - cx) - chw;
            let dy = Math.abs(qy - cy) - chh;
            if (dx < 0) dx = 0;
            if (dy < 0) dy = 0;
            f1[idx] += Math.exp(-(dx * dx + dy * dy) * is1);
          }
        }
      }
      const c0 = Math.sqrt(-Math.log(0.35)), fMin = Math.exp(-26);
      for (let i = 0; i < N; i++) {
        const g = Math.log(Math.max(f1[i], fMin));
        out[i] = sig * (Math.sqrt(Math.max(-g, 0)) - c0) - sig * 0.55 * Math.max(g, 0);
      }
      return out;
    }

    function commitField(instant) {
      if (!noiseX) buildNoiseGrid();
      const next = computeField();
      if (instant || !fieldB || fieldB.length !== next.length) {
        fieldA = next; fieldB = next; curMix = 1; morphT0 = -1e9;
      } else {
        fieldA = snapshotCurrentField();
        fieldB = next;
        morphT0 = performance.now();
        curMix = 0;
      }
      if (config.onFieldChanged) config.onFieldChanged(api);
    }
    window.commit = () => commitField(false);

    function snapshotCurrentField() {
      if (!fieldA || !fieldB || curMix >= 0.999) return fieldB;
      const m = curMix, out = new Float32Array(fieldB.length);
      for (let i = 0; i < out.length; i++) out[i] = fieldA[i] + (fieldB[i] - fieldA[i]) * m;
      return out;
    }

    function targetFieldAt(x, y) {
      if (!fieldB) return 200;
      const fx = Math.min(Math.max(x / STEP, 0), Gw - 1.001);
      const fy = Math.min(Math.max(y / STEP, 0), Gh - 1.001);
      const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
      const i = iy * Gw + ix;
      const b00 = fieldB[i], b10 = fieldB[i + 1], b01 = fieldB[i + Gw], b11 = fieldB[i + Gw + 1];
      return (b00 * (1 - tx) + b10 * tx) * (1 - ty) + (b01 * (1 - tx) + b11 * tx) * ty;
    }

    function fieldAt(x, y) {
      const vb = targetFieldAt(x, y);
      if (curMix >= 0.999 || !fieldA || !fieldB) return vb;
      const fx = Math.min(Math.max(x / STEP, 0), Gw - 1.001);
      const fy = Math.min(Math.max(y / STEP, 0), Gh - 1.001);
      const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
      const i = iy * Gw + ix;
      const a00 = fieldA[i], a10 = fieldA[i + 1], a01 = fieldA[i + Gw], a11 = fieldA[i + Gw + 1];
      const va = (a00 * (1 - tx) + a10 * tx) * (1 - ty) + (a01 * (1 - tx) + a11 * tx) * ty;
      return va + (vb - va) * curMix;
    }

    function addRipple(x, y, power) {
      ripples.push({ x, y, r: 6, maxR: 95 + (power || 1) * 45, a: 0.72, speed: 52 + (power || 1) * 18 });
      if (ripples.length > 18) ripples.shift();
    }
    window.addRipple = addRipple;

    function drawRipples(ctx, strokeRgb) {
      const rgb = strokeRgb || '255,255,255';
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += rp.speed * 0.033;
        rp.a *= 0.95;
        if (rp.a < 0.025 || rp.r > rp.maxR) { ripples.splice(i, 1); continue; }
        ctx.save();
        ctx.strokeStyle = `rgba(${rgb},${rp.a.toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        if (rp.r > 22) {
          ctx.strokeStyle = `rgba(${rgb},${(rp.a * 0.55).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r * 0.65, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, PREVIEW ? 1 : 2);
      W = window.innerWidth; H = window.innerHeight;
      window.W = W; window.H = H;
      cv.width = Math.max(1, Math.round(W * dpr));
      cv.height = Math.max(1, Math.round(H * dpr));
      cv._scale = dpr;
      buildNoiseGrid();
      commitField(true);
      if (config.onResize) config.onResize(api);
    }

    function drawGhosts() {
      let box = document.getElementById('ghosts');
      if (!box) {
        box = document.createElement('div');
        box.id = 'ghosts';
        box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;';
        document.body.appendChild(box);
      }
      box.innerHTML = icons.map(ic =>
        `<div style="position:absolute;left:${ic.x}px;top:${ic.y}px;width:${ic.w}px;height:${ic.h}px">` +
        `<i style="position:absolute;left:50%;top:4px;width:44px;height:44px;margin-left:-22px;border-radius:9px;background:rgba(255,255,255,.88);box-shadow:2px 5px 8px rgba(20,35,55,.26)"></i>` +
        `<b style="position:absolute;left:14%;right:14%;top:56px;height:9px;border-radius:5px;background:rgba(255,255,255,.78)"></b></div>`
      ).join('');
    }

    function sampleIconsForBrowser() {
      const list = [];
      const add = (c, r) => list.push({ x: 14 + c * 82, y: 14 + r * 102, w: 76, h: 92 });
      for (let c = 0; c < 3; c++) for (let r = 0; r < 6; r++) add(c, r);
      for (const [c, r] of [[7, 1], [8, 1], [7, 2], [12, 3], [13, 3], [13, 4], [14, 4]]) add(c, r);
      return list;
    }

    function draw(now) {
      const sc = cv._scale || dpr || 1;
      if (curMix < 1) {
        const u = Math.min(1, Math.max(0, (now - morphT0) / MORPH_MS));
        curMix = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      }
      ctx.save();
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      config.render(ctx, api, now * 0.001);
      ctx.restore();
    }
    window.draw = draw;

    function loop(now) {
      rafScheduled = false;
      if (!paused) ensureLoop();
      const targetInterval = lowPower ? 48 : 31;
      if (now - lastTick < targetInterval) return;
      lastTick = now;
      frameN++;
      window.frameN = frameN;
      if (typeof window.draw === 'function') window.draw(now);
      else draw(now);
    }

    function handleMessage(raw) {
      let m = raw;
      if (typeof raw === 'string') { try { m = JSON.parse(raw); } catch (e) { return; } }
      if (!m || !m.t) return;
      if (m.t === 'pause') {
        window.paused = PREVIEW ? false : !!m.v;
      } else if (m.t === 'lowPower') {
        lowPower = !!m.v;
      } else if (m.t === 'displayLayout') {
        worldOffset = { x: m.multi ? (m.x || 0) : 0, y: m.multi ? (m.y || 0) : 0, multi: !!m.multi };
        buildNoiseGrid();
        commitField(true);
      } else if (m.t === 'settings') {
        const v = m.v || {};
        if (typeof v.seed === 'number' && v.seed !== seed) {
          seed = v.seed;
          buildNoiseGrid();
          commitField(true);
          if (config.onReseed) config.onReseed(api);
        }
        let rebuild = false, otherChanged = false;
        for (const k in v) {
          if (P[k] !== v[k]) {
            P[k] = v[k];
            if (k === 'sigma' || k === 'warp' || k === 'adaptive') rebuild = true;
            else if (k !== 'brightness' && k !== 'seed') otherChanged = true;
          }
        }
        if (v.brightness !== undefined) {
          const b = Math.max(30, Math.min(100, Number(v.brightness) || 100));
          document.documentElement.style.filter = b >= 99.5 ? '' : `brightness(${(b / 100).toFixed(2)})`;
        }
        if (rebuild) commitField(false);
        if (otherChanged && config.onSettings) config.onSettings(api);
        if (paused) draw(performance.now());
      } else if (m.t === 'reset') {
        Object.assign(P, defaults);
        document.documentElement.style.filter = '';
        commitField(false);
        if (config.onSettings) config.onSettings(api);
        if (paused) draw(performance.now());
      } else if (m.t === 'icons') {
        const k = window.devicePixelRatio || 1;
        icons.length = 0;
        if (m.vis && Array.isArray(m.r)) {
          for (const [l, t, r, b] of m.r) icons.push({ x: l / k, y: t / k, w: (r - l) / k, h: (b - t) / k });
        }
        if (PREVIEW) drawGhosts();
        commitField(frameN < 3);
        if (paused) draw(performance.now());
      }
    }

    const api = {
      get W() { return W; },
      get H() { return H; },
      get P() { return P; },
      get seed() { return seed; },
      get icons() { return icons; },
      get pointer() { return pointer; },
      get worldOffset() { return worldOffset; },
      STEP, hash2, vnoise, fbm, fieldAt, targetFieldAt, addRipple, drawRipples
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pagehide', () => { paused = true; cv.width = 1; cv.height = 1; });
    window.addEventListener('deskland:pointer', e => { Object.assign(pointer, e.detail || {}); });
    window.addEventListener('deskland:click', e => {
      const d = e.detail || {};
      addRipple(d.x, d.y, 1.25);
      if (config.onClick) config.onClick(d.x, d.y, api);
    });
    cv.addEventListener('mousemove', e => { pointer = { x: e.clientX, y: e.clientY, down: pointer.down, inside: true }; });
    cv.addEventListener('click', e => {
      if (!WALL) {
        addRipple(e.clientX, e.clientY, 1.25);
        if (config.onClick) config.onClick(e.clientX, e.clientY, api);
      }
    });

    resize();
    if (!WALL && !PREVIEW) {
      icons.push(...sampleIconsForBrowser());
      drawGhosts();
      commitField(true);
    }
    if (PREVIEW) {
      window.addEventListener('message', ev => handleMessage(ev.data));
      parent.postMessage(JSON.stringify({ t: 'ready' }), '*');
    } else if (window.chrome && window.chrome.webview) {
      window.chrome.webview.addEventListener('message', ev => handleMessage(ev.data));
      window.chrome.webview.postMessage('ready');
    } else {
      window.addEventListener('message', ev => handleMessage(ev.data));
    }

    if (config.init) config.init(api);
    ensureLoop();
    return api;
  }

  window.LexDeskScene = { create: createEngine };
})();
