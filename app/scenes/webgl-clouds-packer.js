// LexDesk WebGL2 Volumetric Cloud Spatial-Grid Packer (for Небо, Океан, Озеро)
// Derived from GPL-3.0 Deskland meadow.html uCirc / cloudDist architecture.
(function () {
  'use strict';

  const BASE_CELL_G = 48, CIRC_K = 36;
  const sstep = (a, b, x) => { const d = b - a; if (Math.abs(d) < 1e-6) return x >= b ? 1 : 0; const t = Math.min(Math.max((x - a) / d, 0), 1); return t * t * (3 - 2 * t); };

  function createCloudPacker(gl, getEnv) {
    let circTex = null, circBuf = null, cgW = 0, cgH = 0, activeCellG = BASE_CELL_G;
    let skyClouds = [], flowT = 0, massList = null, massT = -1e9, initialSpawn = true;
    const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;

    function makeSkyCloud(x, H) {
      const rnd = Math.random, R = 114;
      const n = 3 + Math.floor(rnd() * 3), w = R * (1.0 + n * 0.5), body = [];
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5, r = R * (0.6 - Math.abs(t) * 0.45 + rnd() * 0.12);
        body.push([t * w, -r * 0.55, r]);
      }
      for (let i = 0; i < n - 1; i++) {
        const t = n === 2 ? 0 : i / (n - 2) - 0.5, r = R * (0.55 + rnd() * 0.25);
        body.push([t * w * 0.6 + (rnd() - 0.5) * R * 0.4, -R * (0.5 + rnd() * 0.35), r]);
      }
      if (rnd() < 0.6) body.push([(rnd() - 0.5) * w * 0.3, -R * 1.05, R * (0.4 + rnd() * 0.15)]);
      const ciOf = (px, py) => { let d = 1e9; for (const [cx, cy, r] of body) d = Math.min(d, Math.hypot(px - cx, py - cy) - r); return d; };
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [cx, cy, r] of body) { x0 = Math.min(x0, cx - r); x1 = Math.max(x1, cx + r); y0 = Math.min(y0, cy - r); y1 = Math.max(y1, cy + r); }
      const circles = [], Rm = R * (0.62 / 1.2);
      const layer = (G, size, band, bandFn, attach) => {
        for (let gy = Math.floor((y0 - G) / G); gy <= Math.ceil((y1 + G) / G); gy++) for (let gx = Math.floor((x0 - G) / G); gx <= Math.ceil((x1 + G) / G); gx++) {
          const px = (gx + 0.1 + rnd() * 0.8) * G, py = (gy + 0.1 + rnd() * 0.8) * G, ci = ciOf(px, py);
          if (ci > 0 || ci < band) continue;
          let r = G * (size[0] + (size[1] - size[0]) * rnd()) * bandFn(ci);
          if (attach) { let att = 0; for (const [cx, cy, cr] of circles) att = Math.max(att, sstep(0.2 * r, 0.6 * r, cr + r - Math.hypot(cx - px, cy - py))); r *= att; }
          r *= sstep(5, 11, r);
          if (r >= 0.5) circles.push([px, py, r, rnd()]);
        }
      };
      layer(90, [0.55, 0.85], -1e9, ci => sstep(-18, -58, ci), false);
      layer(Rm, [0.6, 0.95], -1e9, ci => sstep(-0.1 * Rm, -0.7 * Rm, ci), false);
      for (const [cx, cy, r] of body) if (r > 0.75 * Rm) circles.push([cx, cy, r - 0.75 * Rm, rnd()]);
      layer(29, [0.5, 0.9], -Rm, ci => sstep(-0.05 * Rm, -0.35 * Rm, ci) * (1 - sstep(-0.7 * Rm, -Rm, ci)), true);
      layer(20, [0.45, 0.8], -0.6 * Rm, ci => sstep(0, -0.2 * Rm, ci) * (1 - sstep(-0.4 * Rm, -0.6 * Rm, ci)), true);
      return { x, y: 80 + rnd() * Math.max(100, H - 168), circles, v: 0.7 + rnd() * 0.6, grow: 0, hw: Math.max(-x0, x1) + 20 };
    }

    function stepClouds(dt, wantCount) {
      const { W, H, P } = getEnv();
      const flow = Number(P.flow ?? 1);
      flowT += dt * flow;
      const want = wantCount !== undefined ? wantCount : Math.round(Number(P.cover ?? 0.3) * 10);
      const alive = skyClouds.filter(c => !c.dying);
      for (let i = want; i < alive.length; i++) alive[i].dying = true;
      for (let n = alive.length; n < want; n++) {
        let best = null, bestD = -1;
        for (let k = 0; k < 16; k++) {
          const c = makeSkyCloud(Math.random() * W, H);
          const dmin = Math.min(1e9, ...skyClouds.map(o => Math.hypot((o.x - c.x) / 1.6, o.y - c.y)));
          if (dmin > bestD) { bestD = dmin; best = c; }
        }
        if (best) { if (initialSpawn) best.grow = 1; skyClouds.push(best); }
      }
      if (want > 0) initialSpawn = false;
      for (let i = skyClouds.length - 1; i >= 0; i--) {
        const c = skyClouds[i];
        c.x += flow * 10 * c.v * dt;
        c.grow = c.dying ? c.grow - dt * 0.5 : Math.min(1, c.grow + dt * 0.5);
        if (c.grow <= 0) { skyClouds.splice(i, 1); continue; }
        if (c.x - c.hw > W + 50) { const next = makeSkyCloud(-c.hw - 50, H); next.grow = 1; skyClouds[i] = next; }
      }
    }

    function buildMassCircles() {
      const { W, H, P, FB, iconClouds, hash2, curS } = getEnv();
      const list = [], R = 95, big = new Map();
      if (!FB || !iconClouds) return list;
      const edge = Number(P.edge ?? 0);
      const layer = (G, k0, size, band, isBig) => {
        for (let cy = -Math.ceil(2 * R / G); cy <= Math.ceil((H + 2 * R) / G); cy++) for (let cx = -Math.ceil(2 * R / G); cx <= Math.ceil((W + 2 * R) / G); cx++) {
          const ox = hash2(cx, cy, k0), oy = hash2(cx, cy, k0 + 1), rr = hash2(cx, cy, k0 + 2), ph = hash2(cx, cy, k0 + 3);
          const x = (cx + 0.1 + ox * 0.8) * G, y = (cy + 0.1 + oy * 0.8) * G;
          const ci = curS(x, y) - edge;
          if (ci > 0 || ci < band[1] - 10) continue;
          let r = G * (size[0] + (size[1] - size[0]) * rr) * band[2](ci);
          let att = sstep(ci + 0.6 * R - 4, ci + 0.6 * R + 12, r);
          if (!isBig) {
            const bx = Math.floor(x / R), by = Math.floor(y / R);
            for (let j = by - 1; j <= by + 1; j++) for (let i = bx - 1; i <= bx + 1; i++) {
              const o = big.get(i + ',' + j); if (o) att = Math.max(att, sstep(0.2 * r, 0.6 * r, o[2] + r - Math.hypot(o[0] - x, o[1] - y)));
            }
          }
          r *= att * sstep(5, 11, r);
          if (!(r >= 0.5)) continue;
          if (isBig) big.set(cx + ',' + cy, [x, y, r]);
          list.push(x, y, r * (1 + 0.04 * Math.sin(flowT * (0.09 + 0.035 * ph) + ph * 6.283)), ph);
        }
      };
      layer(R, 1, [0.55, 0.9], [0, -1e9, ci => sstep(-0.15 * R, -0.8 * R, ci)], true);
      layer(34, 11, [0.5, 0.9], [0, -R, ci => sstep(-0.05 * R, -0.3 * R, ci) * (1 - sstep(-0.7 * RmSafe(R), -R, ci))], false);
      layer(24, 21, [0.45, 0.8], [0, -0.6 * R, ci => sstep(0, -0.15 * R, ci) * (1 - sstep(-0.4 * R, -0.6 * R, ci))], false);
      return list;
    }
    function RmSafe(r) { return r; }

    const wobX = (x, y, r, ph) => (4.5 + 0.12 * r) * (0.85 * Math.sin(flowT * 0.24 + x * 0.011 + y * 0.004) + 0.3 * Math.sin(flowT * 0.3 + ph * 6.283));
    const wobY = (x, y, r, ph) => (4.5 + 0.12 * r) * (0.65 * Math.sin(flowT * 0.2 + y * 0.013 - x * 0.006 + 1.7) + 0.25 * Math.cos(flowT * 0.28 + ph * 6.283));

    function uploadCircles(tSec) {
      const { W, H, curMix } = getEnv();
      gl.activeTexture(gl.TEXTURE3);
      const maxGw = Math.max(16, Math.floor(maxTexSize / CIRC_K) - 2);
      const cellG = Math.max(BASE_CELL_G, Math.ceil(W / Math.max(8, maxGw - 8)));
      const gw = Math.min(maxGw, Math.ceil(W / cellG) + 7), gh = Math.ceil(H / cellG) + 7;
      if (!circTex || gw !== cgW || gh !== cgH || cellG !== activeCellG) {
        cgW = gw; cgH = gh; activeCellG = cellG;
        if (circTex) gl.deleteTexture(circTex);
        circTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, circTex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, gw * CIRC_K, gh);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        circBuf = new Float32Array(gw * CIRC_K * gh * 4);
      }
      const morphing = curMix < 1 || !massList || massList.W !== W || massList.H !== H;
      if (morphing || tSec - massT > 0.5) { massList = buildMassCircles(); massList.W = W; massList.H = H; massT = tSec; }
      const list = massList.slice();
      for (let i = 0; i < list.length; i += 4) { const x = list[i], y = list[i + 1], r = list[i + 2], ph = list[i + 3]; list[i] = x + wobX(x, y, r, ph); list[i + 1] = y + wobY(x, y, r, ph); }
      for (const c of skyClouds) {
        const g = c.grow * c.grow * (3 - 2 * c.grow);
        c.circles.forEach(([dx, dy, r, ph], idx) => {
          const rb = r * g * (1 + 0.04 * Math.sin(flowT * (0.09 + 0.035 * ph) + ph * 6.283 + idx));
          if (rb > 0.5) list.push(c.x + dx + wobX(dx, dy, r, ph), c.y + dy + wobY(dx, dy, r, ph), rb, ph);
        });
      }
      circBuf.fill(0);
      const cnt = new Uint8Array(gw * gh), order = [];
      for (let i = 0; i < list.length; i += 4) order.push(i);
      order.sort((a, b) => list[b + 2] - list[a + 2]);
      for (const i of order) {
        const x = list[i], y = list[i + 1], r = list[i + 2] + 6;
        const x0 = Math.max(0, Math.floor((x - r) / cellG) + 4), x1 = Math.min(gw - 1, Math.floor((x + r) / cellG) + 4);
        const y0 = Math.max(0, Math.floor((y - r) / cellG) + 4), y1 = Math.min(gh - 1, Math.floor((y + r) / cellG) + 4);
        for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
          const ci = gy * gw + gx;
          if (cnt[ci] >= CIRC_K) continue;
          const nx = Math.max((gx - 4) * cellG, Math.min(x, (gx - 3) * cellG)), ny = Math.max((gy - 4) * cellG, Math.min(y, (gy - 3) * cellG));
          if ((nx - x) * (nx - x) + (ny - y) * (ny - y) > r * r) continue;
          const o = (ci * CIRC_K + cnt[ci]++) * 4;
          circBuf[o] = x; circBuf[o + 1] = y; circBuf[o + 2] = list[i + 2]; circBuf[o + 3] = list[i + 3];
        }
      }
      gl.bindTexture(gl.TEXTURE_2D, circTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gw * CIRC_K, gh, gl.RGBA, gl.FLOAT, circBuf);
    }

    function bindCloudUniforms(U, edgeVal) {
      if (!circTex || U.uCirc === undefined || U.uCirc === null) return;
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, circTex);
      gl.uniform1i(U.uCirc, 3); gl.uniform2f(U.uCGrid, cgW, cgH);
      gl.uniform1f(U.uCellG, activeCellG); gl.uniform1f(U.uEdge, edgeVal);
    }

    return {
      stepClouds, uploadCircles, bindCloudUniforms,
      invalidateMass() { massList = null; },
      reset() { skyClouds.length = 0; massList = null; initialSpawn = true; },
      dispose() { if (circTex) { gl.deleteTexture(circTex); circTex = null; } }
    };
  }

  window.LexDeskCloudPacker = { create: createCloudPacker, CELL_G: BASE_CELL_G, CIRC_K };
})();
