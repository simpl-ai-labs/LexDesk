// LexDesk Bridge for Downloaded GitHub WebGL Masterpieces (Vanta 3D + WebGL Fluid Simulation)
(function () {
  'use strict';

  const QS = new URLSearchParams(location.search);
  const WALL = QS.has('wallpaper');
  const PREVIEW = QS.has('preview');

  function notifyContextLost() {
    if (WALL && window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage('renderContextLost');
    }
  }

  function bindContextLost(canvas) {
    if (!canvas || canvas.__ldBoundCtxLost) return;
    canvas.__ldBoundCtxLost = true;
    canvas.addEventListener('webglcontextlost', e => {
      if (canvas.__disposing) return;
      e.preventDefault();
      notifyContextLost();
    }, false);
  }

  function initBridge(spec) {
    const cv = document.getElementById('art');
    const ctx = cv.getContext('2d');
    window.cv = cv; window.WALL = WALL; window.PREVIEW = PREVIEW;
    window.__usesSceneEngine = true;
    window.TASKBAR = 48; window.GRID_X0 = 8; window.GRID_Y0 = 8; window.CELL_W = 76; window.CELL_H = 100;

    const defaults = Object.assign({ adaptive: 1, capsuleStyle: 2, brightness: 100 }, spec.defaults || {});
    const P = Object.assign({}, defaults);
    let W = innerWidth, H = innerHeight, dpr = 1;
    let paused = false, lowPower = false, rafScheduled = false, frameN = 0, lastT = 0;
    const icons = [];
    let pointer = { x: W * 0.5, y: H * 0.5, down: false, inside: false };

    window.P = P; window.icons = icons; window.W = W; window.H = H; window.frameN = 0;
    window.commit = () => {};

    function resize() {
      W = innerWidth; H = innerHeight; window.W = W; window.H = H;
      dpr = PREVIEW ? 0.65 : Math.min(devicePixelRatio || 1, 1.75);
      const box = cv.getBoundingClientRect();
      cv.width = Math.max(1, Math.round((box.width || W) * dpr));
      cv.height = Math.max(1, Math.round((box.height || H) * dpr));
      cv._scale = dpr;
      if (spec.onResize) spec.onResize(W, H, dpr, P);
    }

    function drawIconCapsules(c) {
      if (Number(P.adaptive) === 0 || !icons.length) return;
      const style = Number(P.capsuleStyle ?? 2);
      if (style === 2) return; // Без подложки (по умолчанию чистый 3D-экран)
      c.save();
      if (style === 0) {
        const boxes = icons.map(ic => ({ x0: ic.x - 10, y0: ic.y - 8, x1: ic.x + ic.w + 10, y1: ic.y + ic.h + 10 }));
        let merged = true;
        while (merged) {
          merged = false;
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i], b = boxes[j];
              if (a.x0 <= b.x1 + 14 && a.x1 + 14 >= b.x0 && a.y0 <= b.y1 + 14 && a.y1 + 14 >= b.y0) {
                a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0);
                a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1);
                boxes.splice(j, 1); merged = true; break;
              }
            }
            if (merged) break;
          }
        }
        c.fillStyle = 'rgba(15, 23, 42, 0.24)';
        c.strokeStyle = 'rgba(255, 255, 255, 0.20)';
        c.lineWidth = 1.1;
        for (const b of boxes) {
          c.beginPath();
          const rw = b.x1 - b.x0, rh = b.y1 - b.y0;
          c.roundRect ? c.roundRect(b.x0, b.y0, rw, rh, 18) : c.rect(b.x0, b.y0, rw, rh);
          c.fill(); c.stroke();
        }
      } else {
        for (let i = 0; i < icons.length; i++) {
          const ic = icons[i];
          const cx = ic.x + ic.w * 0.5, cy = ic.y + ic.h * 0.52, r = Math.max(ic.w, ic.h) * 0.65;
          const g = c.createRadialGradient(cx, cy, 6, cx, cy, r);
          g.addColorStop(0, 'rgba(8, 12, 24, 0.32)');
          g.addColorStop(1, 'rgba(8, 12, 24, 0)');
          c.fillStyle = g;
          c.beginPath(); c.arc(cx, cy, r, 0, 6.283); c.fill();
        }
      }
      c.restore();
    }

    function drawGhosts() {
      let box = document.getElementById('ghosts');
      if (!box) { box = document.createElement('div'); box.id = 'ghosts'; box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;'; document.body.appendChild(box); }
      box.innerHTML = icons.map(ic => `<div style="position:absolute;left:${ic.x}px;top:${ic.y}px;width:${ic.w}px;height:${ic.h}px"><i style="position:absolute;left:50%;top:4px;width:44px;height:44px;margin-left:-22px;border-radius:9px;background:rgba(255,255,255,.88);box-shadow:2px 5px 8px rgba(20,35,55,.26)"></i><b style="position:absolute;left:14%;right:14%;top:56px;height:9px;border-radius:5px;background:rgba(255,255,255,.78)"></b></div>`).join('');
    }

    function ensureLoop() { if (!paused && !rafScheduled) { rafScheduled = true; requestAnimationFrame(loop); } }
    Object.defineProperty(window, 'paused', {
      configurable: true, get: () => paused,
      set: v => {
        const n = !!v; if (paused === n) return;
        paused = n; lastT = 0;
        if (spec.onPause) spec.onPause(paused);
        window.dispatchEvent(new CustomEvent('deskland:pause', { detail: { paused } }));
        if (!paused) ensureLoop();
      }
    });

    function draw(now) {
      const sc = cv._scale || dpr || 1;
      const srcCanvas = spec.renderSource(now, W, H, P, icons, pointer);
      ctx.save();
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0) {
        ctx.drawImage(srcCanvas, 0, 0, W, H);
      }
      drawIconCapsules(ctx);
      ctx.restore();
    }
    window.draw = draw;

    function loop(now) {
      rafScheduled = false;
      if (!paused) ensureLoop();
      if (now - lastT < (lowPower ? 48 : 31)) return;
      lastT = now;
      frameN++; window.frameN = frameN;
      if (typeof window.draw === 'function') window.draw(now); else draw(now);
    }

    function handleMessage(raw) {
      let m = raw; if (typeof raw === 'string') { try { m = JSON.parse(raw); } catch (e) { return; } }
      if (!m || !m.t) return;
      if (m.t === 'pause') window.paused = PREVIEW ? false : !!m.v;
      else if (m.t === 'lowPower') lowPower = !!m.v;
      else if (m.t === 'settings') {
        const v = m.v || {};
        const seedChanged = v.seed !== undefined && v.seed !== P.seed;
        Object.assign(P, v);
        if (v.brightness !== undefined) {
          const b = Math.max(30, Math.min(100, Number(v.brightness ?? 100)));
          document.documentElement.style.filter = b >= 99.5 ? '' : `brightness(${(b / 100).toFixed(2)})`;
        }
        if (seedChanged && spec.onReseed) spec.onReseed(P);
        if (spec.onSettings) spec.onSettings(P, v);
        if (paused) draw(performance.now());
      } else if (m.t === 'reset') {
        Object.assign(P, defaults); document.documentElement.style.filter = '';
        if (spec.onSettings) spec.onSettings(P, P);
        if (paused) draw(performance.now());
      } else if (m.t === 'icons') {
        const k = devicePixelRatio || 1;
        icons.length = 0;
        if (m.vis && Array.isArray(m.r)) for (const [l, t, r, b] of m.r) icons.push({ x: l / k, y: t / k, w: (r - l) / k, h: (b - t) / k });
        if (PREVIEW) drawGhosts();
        if (paused) draw(performance.now());
      }
    }

    resize();
    if (!WALL && !PREVIEW) {
      for (let c = 0; c < 3; c++) for (let r = 0; r < 5; r++) icons.push({ x: 14 + c * 82, y: 14 + r * 102, w: 76, h: 92 });
      drawGhosts();
    }
    if (spec.init) spec.init(W, H, dpr, P);

    addEventListener('resize', resize);
    addEventListener('pagehide', () => { paused = true; if (spec.onDestroy) spec.onDestroy(); cv.width = 1; cv.height = 1; });
    addEventListener('deskland:pointer', e => {
      const wasInside = pointer.inside;
      Object.assign(pointer, e.detail || {});
      if (pointer.inside) {
        if (spec.onPointerMove) spec.onPointerMove(pointer.x, pointer.y, W, H, P);
      } else if (wasInside && spec.onPointerLeave) {
        spec.onPointerLeave(P);
      }
    });
    addEventListener('deskland:click', e => {
      const d = e.detail || {};
      if (spec.onClick) spec.onClick(d.x, d.y, W, H, P);
    });
    cv.addEventListener('mousemove', e => { if (!WALL && spec.onPointerMove) spec.onPointerMove(e.clientX, e.clientY, W, H, P); });
    cv.addEventListener('mouseleave', () => { if (!WALL && spec.onPointerLeave) spec.onPointerLeave(P); });
    cv.addEventListener('click', e => { if (!WALL && spec.onClick) spec.onClick(e.clientX, e.clientY, W, H, P); });

    if (PREVIEW) { addEventListener('message', ev => handleMessage(ev.data)); parent.postMessage(JSON.stringify({ t: 'ready' }), '*'); }
    else if (window.chrome && window.chrome.webview) { window.chrome.webview.addEventListener('message', ev => handleMessage(ev.data)); window.chrome.webview.postMessage('ready'); }
    else addEventListener('message', ev => handleMessage(ev.data));

    ensureLoop();
  }

  function destroyVantaEffect(eff) {
    if (!eff) return;
    if (eff.req) { cancelAnimationFrame(eff.req); eff.req = 0; }
    const renderer = eff.renderer;
    const glCanvas = renderer && renderer.domElement;
    if (glCanvas) glCanvas.__disposing = true;
    try {
      if (eff.bufferTarget && eff.bufferTarget.dispose) eff.bufferTarget.dispose();
      if (eff.bufferFeedback && eff.bufferFeedback.dispose) eff.bufferFeedback.dispose();
      if (eff.gpuCompute && Array.isArray(eff.gpuCompute.variables)) {
        for (const v of eff.gpuCompute.variables) {
          if (Array.isArray(v.renderTargets)) v.renderTargets.forEach(rt => rt && rt.dispose && rt.dispose());
        }
      }
    } catch (e) {}
    try { eff.destroy(); } catch (e) {}
    try {
      if (renderer) {
        if (renderer.dispose) renderer.dispose();
        if (renderer.forceContextLoss) renderer.forceContextLoss();
      }
      if (glCanvas) { glCanvas.width = 1; glCanvas.height = 1; }
    } catch (e) {}
  }

  function mountVanta(effectFactory, defaults, mapOptions) {
    let effect = null, rebuildTimer = 0;
    const hostEl = document.getElementById('vantaHost');

    function rebuild(P) {
      clearTimeout(rebuildTimer); rebuildTimer = 0;
      destroyVantaEffect(effect); effect = null;
      const mapped = mapOptions(P);
      const opts = Object.assign({
        el: hostEl, THREE: window.THREE, mouseControls: false, touchControls: false, gyroControls: false,
        minHeight: 120, minWidth: 120
      }, mapped);
      try { effect = effectFactory(opts); } catch (e) { effect = null; }
      const ctxOk = effect && effect.renderer && typeof effect.renderer.getContext === 'function' && effect.renderer.getContext();
      if (!ctxOk) {
        destroyVantaEffect(effect); effect = null;
        notifyContextLost();
        return;
      }
      if (PREVIEW && effect.options && mapped.scale === undefined) {
        const targetScale = Math.max(Number(effect.options.scale) || 1, 2);
        if (effect.options.scale !== targetScale) {
          effect.options.scale = targetScale;
          if (effect.resize) effect.resize();
        }
      }
      bindContextLost(effect.renderer.domElement);
      if (effect.req) { cancelAnimationFrame(effect.req); effect.req = 0; }
    }

    function scheduleRebuild(P) {
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => {
        rebuild(P);
        if (window.paused && typeof window.draw === 'function') window.draw(performance.now());
      }, 220);
    }

    initBridge({
      defaults,
      init(W, H, dpr, P) { rebuild(P); },
      onResize() {
        if (effect && effect.resize) {
          effect.resize();
          if (effect.req) { cancelAnimationFrame(effect.req); effect.req = 0; }
        }
      },
      onSettings(P, patch) {
        if (patch && Object.keys(patch).every(k => k === 'adaptive' || k === 'capsuleStyle' || k === 'brightness')) return;
        if (patch && patch.seed !== undefined) { scheduleRebuild(P); return; }
        // Shader-only Vanta effects (Clouds, Fog, Halo) update uniforms live inside setOptions without touching the WebGL context
        if (effect && typeof effect.setOptions === 'function' && typeof effect.updateUniforms === 'function') {
          effect.setOptions(mapOptions(P));
          return;
        }
        scheduleRebuild(P);
      },
      onPointerMove(x, y, W, H) {
        if (!effect) return;
        if (typeof effect.onMouseMove === 'function') {
          effect.onMouseMove(x / Math.max(1, W), y / Math.max(1, H));
        } else {
          effect.mouseX = x;
          effect.mouseY = y;
          if (!effect.options || !effect.options.mouseEase) {
            if (typeof effect.triggerMouseMove === 'function') effect.triggerMouseMove(x, y);
          }
        }
      },
      onDestroy() { clearTimeout(rebuildTimer); destroyVantaEffect(effect); effect = null; },
      renderSource() {
        if (!effect) return null;
        effect.animationLoop();
        if (effect.req) { cancelAnimationFrame(effect.req); effect.req = 0; }
        return effect.renderer ? effect.renderer.domElement : hostEl.querySelector('canvas');
      }
    });
  }

  window.LexDeskGitHub = { initBridge, mountVanta, bindContextLost, notifyContextLost };
})();
