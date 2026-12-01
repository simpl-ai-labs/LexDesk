// LexDesk WebGL2 Scene: Sky (Небо)
// Authentic Deskland uCirc + smin volumetric clouds + Day/Dusk/Night lighting + red-and-white prop plane with contrail + stars & moon.
(function () {
  'use strict';

  const FS_BODY = `
uniform vec3 uSkyTop, uSkyBot, uCloudHi, uCloudBody, uCloudSh;
uniform vec2 uLight;
uniform float uNight, uMoonOn, uStarAmt, uBirdN;
uniform vec4 uBird[10];
uniform vec4 uPlane;   // x, y, dir (+1/-1), active (0/1)
uniform vec4 uRip[6];

// Twinkling stars + cross-shaped sparkles when uStarAmt > 1.0 (matching en.json spec)
float starLayer(vec2 p, float scale, float density, float t) {
  vec2 q = p / scale;
  vec2 cid = floor(q), f = fract(q);
  float h = hash2(cid + 19.3 + uSeed * 0.05);
  if (h > density) return 0.0;
  vec2 ctr = 0.2 + 0.6 * vec2(hash2(cid + 3.7), hash2(cid + 8.1));
  vec2 d = (f - ctr) * scale;
  float tw = 0.58 + 0.42 * sin(t * (1.2 + hash2(cid + 5.5) * 2.2) + h * 40.0);
  float sz = (0.85 + 1.15 * pow(hash2(cid + 11.9), 2.0)) * uStarAmt;
  float core = 1.0 - ss(0.35 * sz, 1.55 * sz, length(d));
  float sparkle = 0.0;
  if (sz > 1.25 && h < density * 0.28) {
    float arm = max(
      (1.0 - ss(0.0, 0.85, abs(d.y))) * (1.0 - ss(1.0, 5.2 * sz, abs(d.x))),
      (1.0 - ss(0.0, 0.85, abs(d.x))) * (1.0 - ss(1.0, 5.2 * sz, abs(d.y)))
    );
    sparkle = arm * 0.72;
  }
  return max(core, sparkle) * tw;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  float t = uTime;
  float g1 = hash2(floor(p * (0.8 * max(uScale, 1.0))) + 0.5);

  // Smooth cartoon sky gradient
  float uy = clamp(p.y / max(uRes.y, 1.0), 0.0, 1.0);
  vec3 col = mix(uSkyTop, uSkyBot, pow(uy, 0.88));
  col *= 1.0 + (N(p, 1600.0).r - 0.5) * 0.03;

  // Stars & glowing Moon at night / late dusk
  if (uNight > 0.02) {
    float st = starLayer(p, 46.0, 0.22, t) + starLayer(p + 17.0, 74.0, 0.14, t * 0.8) * 1.25;
    col += vec3(0.92, 0.96, 1.0) * clamp(st, 0.0, 1.2) * uNight * (1.0 - uy * 0.35);

    if (uMoonOn > 0.5) {
      vec2 moonPos = vec2(uRes.x * 0.82, uRes.y * 0.18);
      float md = length(p - moonPos);
      float halo = exp(-md / 78.0) * 0.28 + exp(-md / 28.0) * 0.22;
      col += vec3(0.72, 0.84, 1.0) * halo * uNight;
      float disc = ss(24.8, 23.4, md);
      if (disc > 0.0) {
        vec3 mCol = vec3(0.98, 0.97, 0.90);
        float cr = ss(6.5, 3.0, length(p - moonPos - vec2(-6.0, -4.0))) * 0.08
                 + ss(5.0, 2.0, length(p - moonPos - vec2(7.0, 5.0))) * 0.07;
        col = mix(col, mCol - cr, disc * uNight);
      }
    }
  }

  // Volumetric puffy clouds (exact meadow.html uCirc + smin + directional sunlight rim)
  vec4 fc = vec4(0.0, -1e9, 0.0, 0.0);
  float d = cloudDist(p, true, fc);
  if (d < 1.5) {
    float hi = d > -22.0 ? ss(-1.0, 1.0, cloudDistSimple(p + uLight * 20.0)) : 0.0;
    vec3 cc = fc.y > -1e8 ? mix(uCloudBody, uCloudSh, fc.w * 0.62) : mix(uCloudBody, uCloudSh, 0.45);
    cc = mix(cc, uCloudHi, hi);
    col = mix(col, cc, ss(1.0, -1.0, d));
  }

  // Little red-and-white prop plane + soft puffing contrail across upper sky (matching sky.webp!)
  if (uPlane.w > 0.5) {
    vec2 q = vec2((p.x - uPlane.x) * uPlane.z, p.y - uPlane.y) / 1.28;
    if (q.x < -13.0 && q.x > -245.0 && abs(q.y) < 18.0) {
      float trailU = (-q.x - 13.0) / 232.0;
      float waveY = sin(q.x * 0.09 + t * 3.0) * (1.2 + trailU * 3.5);
      float puffR = mix(2.6, 8.0, trailU) * (0.82 + 0.35 * sin(q.x * 0.32));
      float cd = abs(q.y - waveY) - puffR * 0.55;
      float cAlpha = ss(1.8, -0.8, cd) * (1.0 - trailU) * 0.78;
      col = mix(col, mix(uCloudBody, uCloudHi, 0.65), cAlpha);
    }
    if (abs(q.x) < 24.0 && abs(q.y) < 14.0) {
      float fuse = (length((q - vec2(0.0, 0.5)) / vec2(14.5, 3.3)) - 1.0) * 3.3;
      float tailFin = max(max(-q.x - 15.0, q.x + 9.5), max(q.y - 0.5, -6.8 - q.y - (q.x + 12.0) * 0.55));
      float wing = (length((q - vec2(1.5, -1.6)) / vec2(6.5, 1.3)) - 1.0) * 1.3;
      float cockpit = length(q - vec2(1.5, -2.2)) - 2.3;
      float propBlur = (length((q - vec2(15.2, 0.4)) / vec2(0.9, 5.2)) - 1.0) * 0.9;

      col = mix(col, vec3(0.86, 0.90, 0.95), ss(0.7, -0.5, propBlur) * (0.45 + 0.35 * sin(t * 55.0)));
      col = mix(col, vec3(0.55, 0.78, 0.94), ss(0.5, -0.5, cockpit));
      float bodyMask = ss(0.6, -0.6, min(fuse, tailFin));
      vec3 bodyCol = q.y < 0.3 ? vec3(0.98, 0.97, 0.95) : vec3(0.86, 0.26, 0.22);
      col = mix(col, bodyCol, bodyMask);
      col = mix(col, vec3(0.94, 0.34, 0.26), ss(0.5, -0.5, wing));
    }
  }

  // Gliding daytime/dusk birds
  for (int i = 0; i < 10; i++) {
    if (float(i) >= uBirdN) break;
    vec4 b = uBird[i]; vec2 d0 = p - b.xy;
    if (dot(d0, d0) < 400.0) {
      vec3 g = gullSD(rot(-b.z) * d0, b.w);
      vec3 wingC = mix(uCloudHi, vec3(0.28, 0.34, 0.44), ss(0.70, 0.84, g.z));
      col = mix(col, wingC, ss(0.6, -0.6, g.y));
      col = mix(col, uCloudHi, ss(0.6, -0.6, g.x));
    }
  }

  // Subtle air/cloud ripples on click
  float rip = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 r = uRip[i]; if (r.w <= 0.0) continue;
    float dist = length(p - r.xy), rad = r.z * 76.0;
    rip = max(rip, (1.0 - ss(0.9, 2.4, abs(dist - rad))) * exp(-r.z * 1.5) * r.w);
  }
  col = mix(col, uCloudHi, rip * 0.55);

  col *= 1.0 + (g1 - 0.5) * 0.025;
  o = vec4(col, 1.0);
}`;

  const PALETTES = {
    day: {
      skyTop: [0.19, 0.50, 0.82], skyBot: [0.50, 0.76, 0.92],
      hi: [1.00, 1.00, 0.99], body: [0.91, 0.95, 0.99], sh: [0.78, 0.86, 0.94],
      light: [-0.6, -0.8], night: 0
    },
    dusk: {
      skyTop: [0.22, 0.24, 0.52], skyBot: [0.95, 0.58, 0.45],
      hi: [1.00, 0.89, 0.72], body: [0.93, 0.76, 0.76], sh: [0.66, 0.54, 0.68],
      light: [-0.82, -0.55], night: 0.22
    },
    night: {
      skyTop: [0.04, 0.08, 0.18], skyBot: [0.11, 0.20, 0.36],
      hi: [0.78, 0.86, 0.96], body: [0.46, 0.56, 0.72], sh: [0.30, 0.39, 0.55],
      light: [0.65, -0.75], night: 1.0
    }
  };

  function resolvePalette(mode) {
    if (mode === 1) return PALETTES.day;
    if (mode === 2) return PALETTES.dusk;
    if (mode === 3) return PALETTES.night;
    const hr = new Date().getHours() + new Date().getMinutes() / 60;
    if (hr >= 7 && hr < 17.5) return PALETTES.day;
    if ((hr >= 5.5 && hr < 7) || (hr >= 17.5 && hr < 19.5)) return PALETTES.dusk;
    return PALETTES.night;
  }

  const birdBuf = new Float32Array(40), ripBuf = new Float32Array(24);
  let birds = [], plane = { active: false, x: -120, y: 140, dir: 1, cooldown: 2.5 }, mainPR = null;

  function syncBirds(api) {
    const want = Math.max(0, Math.min(10, Math.round(Number(api.P.birds ?? 4))));
    while (birds.length > want) birds.pop();
    while (birds.length < want) birds.push({ x: Math.random() * api.W, y: Math.random() * api.H * 0.8, h: Math.random() * 6.28, v: 36 + Math.random() * 14, ph: Math.random() * 6, mode: 0, modeT: 3 });
  }

  LexDeskGL.create({
    iconClouds: true,
    defaults: { time: 0, sigma: 76, warp: 28, cover: 0.35, flow: 1.0, birds: 4, plane: 1, moon: 1, stars: 1.0, edge: 0 },
    init(api) {
      mainPR = api.compileProgram(api.GLSL_COMMON + api.GLSL_CLOUDS + FS_BODY);
      syncBirds(api);
      // Spawn initial plane right away when plane > 0 so preview & desktop showcase it nicely
      if (Number(api.P.plane ?? 1) > 0) {
        plane = { active: true, x: api.W * 0.62, y: Math.max(70, api.H * 0.16), dir: 1, cooldown: 8 };
      }
    },
    onSettings(api) { syncBirds(api); },
    onClick(x, y, api) {
      if (Number(api.P.plane ?? 1) > 0 && !plane.active) {
        plane = { active: true, x: x < api.W * 0.5 ? -60 : api.W + 60, y: Math.max(60, Math.min(api.H * 0.45, y)), dir: x < api.W * 0.5 ? 1 : -1, cooldown: 10 };
      }
    },
    render(api, now, tSec, dt) {
      const P = api.P, pal = resolvePalette(Number(P.time ?? 0));
      api.stepClouds(dt);
      api.uploadCircles(tSec);
      api.packRipples(now, ripBuf);

      // Plane flight across upper sky
      const planeMode = Number(P.plane ?? 1);
      if (planeMode === 0) {
        plane.active = false;
      } else if (plane.active) {
        plane.x += plane.dir * 46 * dt;
        if (plane.x < -300 || plane.x > api.W + 300) {
          plane.active = false;
          plane.cooldown = planeMode === 2 ? (3 + Math.random() * 4) : (12 + Math.random() * 12);
        }
      } else if ((plane.cooldown -= dt) <= 0) {
        plane.dir = Math.random() < 0.5 ? 1 : -1;
        plane.x = plane.dir > 0 ? -80 : api.W + 80;
        plane.y = 65 + Math.random() * Math.max(80, api.H * 0.28);
        plane.active = true;
      }

      // Birds don't fly at night (per Deskland spec!)
      const activeBirds = pal.night > 0.7 ? 0 : birds.length;
      birds.forEach(b => {
        if ((b.modeT -= dt) <= 0) { b.mode = Math.random() < 0.4 ? (Math.random() < 0.5 ? -1 : 1) : 0; b.modeT = 4 + Math.random() * 5; }
        if (b.x < -80 || b.x > api.W + 80 || b.y < -80 || b.y > api.H + 80) {
          const d = Math.atan2(api.H * 0.45 - b.y, api.W * 0.5 - b.x) - b.h;
          b.h += Math.atan2(Math.sin(d), Math.cos(d)) * dt * 1.3;
        } else b.h += b.mode * 0.45 * dt;
        b.ph = (b.ph + dt * 8) % 6.283;
        b.x += Math.cos(b.h) * b.v * dt; b.y += Math.sin(b.h) * b.v * dt;
      });
      birdBuf.fill(0);
      for (let i = 0; i < activeBirds; i++) { const b = birds[i]; birdBuf.set([b.x, b.y, b.h, 0.72 + 0.28 * Math.cos(b.ph)], i * 4); }

      api.bindBaseUniforms(mainPR, now);
      const { U } = mainPR, gl = api.gl;
      gl.uniform3fv(U.uSkyTop, pal.skyTop); gl.uniform3fv(U.uSkyBot, pal.skyBot);
      gl.uniform3fv(U.uCloudHi, pal.hi); gl.uniform3fv(U.uCloudBody, pal.body); gl.uniform3fv(U.uCloudSh, pal.sh);
      gl.uniform2fv(U.uLight, pal.light);
      gl.uniform1f(U.uNight, pal.night);
      gl.uniform1f(U.uMoonOn, Number(P.moon ?? 1));
      gl.uniform1f(U.uStarAmt, Number(P.stars ?? 1.0));
      gl.uniform1f(U.uBirdN, activeBirds);
      gl.uniform4fv(U.uBird, birdBuf);
      gl.uniform4f(U.uPlane, plane.x, plane.y, plane.dir, plane.active ? 1 : 0);
      gl.uniform4fv(U.uRip, ripBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  });
})();
