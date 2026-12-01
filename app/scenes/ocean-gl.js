// LexDesk WebGL2 Scene: Ocean (Океан)
// Authentic Deskland uCirc volumetric clouds + cast deep-sea shadows + 3D perspective sailboats + foamy-wake yachts.
(function () {
  'use strict';

  const FS_BODY = `
uniform float uFlow, uBoatN, uYachtN, uBirdN;
uniform vec4 uBoat[8];    // x, y, heading, phase
uniform vec4 uYacht[6];   // x, y, heading, speed
uniform vec4 uBird[10];
uniform vec4 uRip[6];

const vec3 SEA_TOP = vec3(0.14, 0.42, 0.81), SEA_BOT = vec3(0.20, 0.50, 0.87);
const vec3 CLOUD_SHADOW = vec3(0.56, 0.66, 0.85);
const vec3 CLOUD_HI = vec3(1.00, 1.00, 1.00), CLOUD_BODY = vec3(0.90, 0.94, 0.98), CLOUD_SH = vec3(0.77, 0.84, 0.92);
const vec2 LIGHT = vec2(-0.6, -0.8);
const vec2 SHADOW_OFF = vec2(96.0, 132.0);

float triSD(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 e0 = b - a, e1 = c - b, e2 = a - c;
  float crossP = e0.x * e2.y - e0.y * e2.x;
  if (abs(crossP) < 1e-3) return 1e4;
  vec2 v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(crossP);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)),
                   vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))),
                   vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  float t = uTime;
  vec2 gp = floor(p * (0.8 * max(uScale, 1.0)));
  float g1 = hash2(gp + 0.5), g2 = hash2(gp + 7.3);

  // Rich cobalt ocean + broad tonal swells + screen-print grain
  float uy = clamp(p.y / max(uRes.y, 1.0), 0.0, 1.0);
  vec3 col = mix(SEA_TOP, SEA_BOT, uy);
  col *= 1.0 + (N(p + vec2(t * uFlow * 4.5, t * uFlow * 1.8), 1100.0).r - 0.5) * 0.075;

  // Signature crisp white horizontal wave-crest dashes (matching ocean.webp!)
  {
    const vec2 WG = vec2(68.0, 42.0);
    vec2 wc = floor(p / WG), wf = fract(p / WG);
    float wh = hash2(wc + 13.7);
    if (wh < 0.26) {
      vec2 wctr = vec2(0.22 + 0.56 * hash2(wc + 2.1), 0.25 + 0.5 * hash2(wc + 6.9));
      float life = fract(t * uFlow * (0.22 + 0.2 * hash2(wc + 4.3)) + wh * 7.0);
      float vis = ss(0.0, 0.2, life) * (1.0 - ss(0.55, 0.95, life));
      float halfW = (3.0 + 4.5 * hash2(wc + 9.5)) * vis;
      vec2 d = (wf - wctr) * WG;
      float dash = (1.0 - ss(0.4, 1.2, abs(d.y))) * (1.0 - ss(halfW, halfW + 1.4, abs(d.x)));
      col = mix(col, vec3(0.95, 0.98, 1.0), dash * 0.86);
    }
  }

  // Interactive click ripples on sea
  float rip = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 r = uRip[i]; if (r.w <= 0.0) continue;
    float dist = length(p - r.xy), rad = r.z * 82.0;
    rip = max(rip, (1.0 - ss(0.8, 2.1, abs(dist - rad))) * exp(-r.z * 1.4) * r.w);
    rip = max(rip, (1.0 - ss(0.6, 1.6, abs(dist - rad * 0.6))) * exp(-r.z * 1.8) * r.w * 0.6);
  }
  col = mix(col, vec3(0.96, 0.99, 1.0), step(g2, rip * 0.92));

  // Sailboats (3D perspective white jib & mainsail + long dark-sapphire sail shadow + V-wake, matching ocean.webp!)
  for (int i = 0; i < 8; i++) {
    if (float(i) >= uBoatN) break;
    vec4 b = uBoat[i];
    vec2 rel = (p - b.xy) / 1.30;
    if (dot(rel, rel) > 4900.0) continue;
    vec2 q = rot(-b.z) * rel;

    // Spreading V-wake + particulate foam behind hull
    if (q.x < -10.0 && q.x > -66.0) {
      float wu = (-q.x - 10.0) / 56.0;
      float armDist = abs(abs(q.y) - (2.4 + wu * 11.5));
      float vLine = (1.0 - ss(0.6, 2.2, armDist)) * (1.0 - wu) * 0.58;
      float centerMist = (1.0 - ss(0.0, 3.0 + wu * 9.0, abs(q.y))) * (1.0 - wu) * 0.26;
      col = mix(col, vec3(0.92, 0.97, 1.0), max(vLine, step(g1, centerMist)));
    }

    // Sharp dark-sapphire triangular sail shadow anchored along rotated hull keel
    mat2 rb = rot(b.z);
    float sailSh = triSD(rel, rb * vec2(15.0, 0.0), rb * vec2(-12.5, 1.5), rb * vec2(2.0, 0.0) + vec2(13.5, 31.0));
    col = mix(col, col * vec3(0.46, 0.58, 0.84), ss(1.0, -0.8, sailSh) * 0.78);

    // Tapered white/gray sailboat hull + dark gray cockpit
    float qt = clamp(q.x / 18.0, -1.0, 1.0);
    float hullW = 6.2 * (1.0 - qt * qt * 0.72) * ss(19.0, 12.0, q.x);
    float hullD = max(abs(q.y) - hullW, max(q.x - 18.5, -16.0 - q.x));
    if (hullD < 1.2) {
      vec3 hc = mix(vec3(0.84, 0.88, 0.93), vec3(0.98, 0.99, 1.0), ss(0.75, 0.25, abs(q.y) / max(hullW, 0.5)));
      float cock = max(abs(q.y) - 3.2, max(q.x + 3.0, -13.0 - q.x));
      hc = mix(hc, vec3(0.46, 0.50, 0.56), ss(0.5, -0.5, cock));
      col = mix(col, hc, ss(0.6, -0.6, hullD));
    }

    // Tall 3D perspective mainsail & foresail (jib) rising in screen-up/wind direction
    float billow = sin(b.w) * 1.4;
    vec2 mastTop = rot(-b.z) * vec2(0.0, -28.0) + vec2(2.0, billow);
    float jib = triSD(q, vec2(2.5, -0.5), vec2(16.5, 0.0), mastTop);
    float mainS = triSD(q, vec2(0.5, 0.5), vec2(-12.5, 1.8), mastTop - vec2(1.5, 0.0));
    col = mix(col, vec3(0.89, 0.93, 0.97), ss(0.55, -0.55, mainS));
    col = mix(col, vec3(0.99, 0.99, 1.00), ss(0.55, -0.55, jib));
  }

  // Motor Yachts (white/gray hull, dark gray windshield, pale gray seats & foamy wakes)
  for (int i = 0; i < 6; i++) {
    if (float(i) >= uYachtN) break;
    vec4 y = uYacht[i];
    vec2 rel = p - y.xy;
    if (dot(rel, rel) > 5400.0) continue;
    vec2 q = rot(-y.z) * rel;

    if (q.x < -14.0 && q.x > -72.0) {
      float wu = (-q.x - 14.0) / 58.0;
      float jet = (1.0 - ss(1.5, 4.0 + wu * 12.0, abs(q.y))) * (1.0 - wu);
      col = mix(col, vec3(0.96, 0.99, 1.0), max(jet * 0.55, step(g2, jet * 0.65)));
    }
    float yt = clamp(q.x / 21.0, -1.0, 1.0);
    float yw = 6.6 * (1.0 - yt * yt * 0.68) * ss(22.0, 13.0, q.x);
    float yd = max(abs(q.y) - yw, max(q.x - 21.5, -16.5 - q.x));
    float ySh = max(abs(q.y - 4.0) - yw, max(q.x - 19.0, -18.0 - q.x));
    col = mix(col, col * vec3(0.50, 0.62, 0.84), ss(1.5, -1.0, ySh) * 0.55);
    if (yd < 1.0) {
      vec3 yc = mix(vec3(0.88, 0.91, 0.95), vec3(0.99, 1.0, 1.0), ss(0.8, 0.2, abs(q.y) / max(yw, 0.5)));
      float glass = (length((q - vec2(4.5, 0.0)) / vec2(5.2, 4.2)) - 1.0) * 4.2;
      yc = mix(yc, vec3(0.28, 0.34, 0.42), ss(0.5, -0.5, max(glass, -q.x + 1.5)));
      float seats = max(abs(q.y) - 3.8, max(q.x + 3.5, -14.0 - q.x));
      yc = mix(yc, vec3(0.78, 0.82, 0.87), ss(0.5, -0.5, seats));
      col = mix(col, yc, ss(0.7, -0.7, yd));
    }
  }

  // Cloud shadows falling onto sea & boats below
  float sd = cloudDistSimple(p - SHADOW_OFF);
  col = mix(col, col * CLOUD_SHADOW, ss(3.5, -3.5, sd) * 0.82);

  // Fluffy white clouds hiding desktop icons & drifting over open ocean
  vec4 fc = vec4(0.0, -1e9, 0.0, 0.0);
  float d = cloudDist(p, true, fc);
  if (d < 1.5) {
    float hi = d > -21.0 ? ss(-1.0, 1.0, cloudDistSimple(p + LIGHT * 20.0)) : 0.0;
    vec3 cc = fc.y > -1e8 ? mix(CLOUD_BODY, CLOUD_SH, fc.w * 0.62) : mix(CLOUD_BODY, CLOUD_SH, 0.45);
    cc = mix(cc, CLOUD_HI, hi);
    col = mix(col, cc, ss(1.0, -1.0, d));
  }

  // White gulls gliding & circling high above
  for (int i = 0; i < 10; i++) {
    if (float(i) >= uBirdN) break;
    vec4 b = uBird[i]; vec2 d0 = p - b.xy, d1 = d0 - vec2(32.0, 50.0);
    if (dot(d1, d1) < 400.0) { vec3 g = gullSD(rot(-b.z) * d1, b.w); col = mix(col, col * vec3(0.68, 0.74, 0.86), ss(1.8, -1.8, min(g.x, g.y)) * 0.25); }
    if (dot(d0, d0) < 400.0) {
      vec3 g = gullSD(rot(-b.z) * d0, b.w);
      vec3 wingC = mix(vec3(0.86, 0.90, 0.95), vec3(0.24, 0.28, 0.34), ss(0.72, 0.82, g.z));
      col = mix(col, wingC, ss(0.6, -0.6, g.y));
      col = mix(col, vec3(1.0, 1.0, 1.0), ss(0.6, -0.6, g.x));
    }
  }

  col *= 1.0 + (g1 - 0.5) * 0.03;
  o = vec4(col, 1.0);
}`;

  const boatBuf = new Float32Array(32), yachtBuf = new Float32Array(24), birdBuf = new Float32Array(40), ripBuf = new Float32Array(24);
  let boats = [], yachts = [], birds = [], mainPR = null;

  function pickOpenSea(api) {
    for (let t = 0; t < 350; t++) {
      const x = 70 + Math.random() * Math.max(80, api.W - 140), y = 70 + Math.random() * Math.max(80, api.H - 150);
      if (api.targetS(x, y) > 65 && api.curS(x, y) > 45) return { x, y };
    }
    return null;
  }

  function syncFleet(api) {
    const wantB = Math.max(0, Math.min(8, Math.round(Number(api.P.boats ?? 3))));
    while (boats.length > wantB) boats.pop();
    while (boats.length < wantB) { const p = pickOpenSea(api); if (!p) break; boats.push({ x: p.x, y: p.y, h: Math.random() * 6.28, ph: Math.random() * 6.28 }); }

    const wantY = Math.max(0, Math.min(6, Math.round(Number(api.P.yachts ?? 2))));
    while (yachts.length > wantY) yachts.pop();
    while (yachts.length < wantY) { const p = pickOpenSea(api); if (!p) break; yachts.push({ x: p.x, y: p.y, h: Math.random() * 6.28, ph: Math.random() * 6.28 }); }

    const wantG = Math.max(0, Math.min(10, Math.round(Number(api.P.birds ?? 4))));
    while (birds.length > wantG) birds.pop();
    while (birds.length < wantG) birds.push({ x: Math.random() * api.W, y: Math.random() * api.H, h: Math.random() * 6.28, v: 36 + Math.random() * 15, ph: Math.random() * 6, mode: 0, modeT: 3 });
  }

  function stepVessel(list, idx, api, dt, speed) {
    const v = list[idx];
    const ax = v.x + Math.cos(v.h) * 70, ay = v.y + Math.sin(v.h) * 70;
    if (ax < 45 || ay < 45 || ax > api.W - 45 || ay > api.H - 85 || api.curS(ax, ay) < 40 || api.targetS(ax, ay) < 40) {
      const gx = api.targetS(v.x + 12, v.y) - api.targetS(v.x - 12, v.y);
      const gy = api.targetS(v.x, v.y + 12) - api.targetS(v.x, v.y - 12);
      const want = Math.atan2(gy + (api.H * 0.5 - v.y) * 0.02, gx + (api.W * 0.5 - v.x) * 0.02);
      v.h += Math.atan2(Math.sin(want - v.h), Math.cos(want - v.h)) * Math.min(1, dt * 1.6);
    } else {
      v.h += Math.sin(performance.now() * 0.0004 + v.ph) * 0.18 * dt;
    }
    v.ph += dt * 1.8;
    v.x += Math.cos(v.h) * speed * dt;
    v.y += Math.sin(v.h) * speed * dt;
    if (api.curS(v.x, v.y) < 10 || api.targetS(v.x, v.y) < 10) {
      const np = pickOpenSea(api);
      if (np) { v.x = np.x; v.y = np.y; v.h = Math.random() * 6.28; } else list.splice(idx, 1);
    }
  }

  LexDeskGL.create({
    iconClouds: true,
    defaults: { sigma: 76, warp: 28, cover: 0.3, flow: 1.0, boats: 3, yachts: 2, birds: 4, edge: 0 },
    init(api) {
      mainPR = api.compileProgram(api.GLSL_COMMON + api.GLSL_CLOUDS + FS_BODY);
      syncFleet(api);
    },
    onFieldChanged(api) { syncFleet(api); },
    onSettings(api) { syncFleet(api); },
    onReseed(api) { boats = []; yachts = []; syncFleet(api); },
    render(api, now, tSec, dt) {
      api.stepClouds(dt);
      api.uploadCircles(tSec);
      api.packRipples(now, ripBuf);

      syncFleet(api);
      for (let i = boats.length - 1; i >= 0; i--) stepVessel(boats, i, api, dt, 13);
      for (let i = yachts.length - 1; i >= 0; i--) stepVessel(yachts, i, api, dt, 26);
      birds.forEach(b => {
        if ((b.modeT -= dt) <= 0) { b.mode = Math.random() < 0.4 ? (Math.random() < 0.5 ? -1 : 1) : 0; b.modeT = 4 + Math.random() * 5; }
        if (b.x < -80 || b.x > api.W + 80 || b.y < -80 || b.y > api.H + 80) {
          const d = Math.atan2(api.H * 0.5 - b.y, api.W * 0.5 - b.x) - b.h;
          b.h += Math.atan2(Math.sin(d), Math.cos(d)) * dt * 1.3;
        } else b.h += b.mode * 0.45 * dt;
        b.ph = (b.ph + dt * 7.5) % 6.283;
        b.x += Math.cos(b.h) * b.v * dt; b.y += Math.sin(b.h) * b.v * dt;
      });

      boatBuf.fill(0); boats.forEach((b, i) => boatBuf.set([b.x, b.y, b.h, b.ph], i * 4));
      yachtBuf.fill(0); yachts.forEach((y, i) => yachtBuf.set([y.x, y.y, y.h, 1], i * 4));
      birdBuf.fill(0); birds.forEach((b, i) => birdBuf.set([b.x, b.y, b.h, 0.72 + 0.28 * Math.cos(b.ph)], i * 4));

      api.bindBaseUniforms(mainPR, now);
      const { U } = mainPR, gl = api.gl;
      gl.uniform1f(U.uFlow, Number(api.P.flow ?? 1.0));
      gl.uniform1f(U.uBoatN, boats.length); gl.uniform4fv(U.uBoat, boatBuf);
      gl.uniform1f(U.uYachtN, yachts.length); gl.uniform4fv(U.uYacht, yachtBuf);
      gl.uniform1f(U.uBirdN, birds.length); gl.uniform4fv(U.uBird, birdBuf);
      gl.uniform4fv(U.uRip, ripBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  });
})();
