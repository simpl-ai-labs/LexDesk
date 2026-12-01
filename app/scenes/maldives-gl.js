// LexDesk WebGL2 Scene: Maldives (Мальдивы)
// Built on the authentic Deskland WebGL2 coastal shader + dark coral reefs + fish schools + sea turtles + painted coconut palms.
(function () {
  'use strict';

  const FS_BODY = `
uniform float uSpeed, uRunup, uShallow, uShoal, uGrain, uWave, uSigma, uSpacing;
uniform float uKayN, uBirdN, uSchN, uTurtN;
uniform vec4 uKay[4];
uniform vec4 uRip[6];
uniform vec4 uBird[8];
uniform vec4 uSchool[8];   // x, y, heading, colorIdx
uniform vec4 uTurtle[5];   // x, y, heading, flipperPhase

const vec3 SEA0 = vec3(0.86, 0.98, 0.94), SEA1 = vec3(0.48, 0.93, 0.89), SEA2 = vec3(0.16, 0.85, 0.83);
const vec3 SEA3 = vec3(0.08, 0.75, 0.78), SEA4 = vec3(0.05, 0.63, 0.71);
const vec3 SAND0 = vec3(0.99, 0.96, 0.90), SAND1 = vec3(0.95, 0.90, 0.84), SAND2 = vec3(0.89, 0.84, 0.80), SAND3 = vec3(0.80, 0.76, 0.76);
const vec3 FOAM = vec3(0.99, 1.00, 0.99);
const vec3 WETSAND = vec3(0.95, 0.89, 0.76);
const vec3 REEF_DARK = vec3(0.04, 0.45, 0.52);

vec3 seaRamp(float v) {
  v = clamp(v, 0.0, 1.0) * 4.0;
  if (v < 1.0) return mix(SEA0, SEA1, v);
  if (v < 2.0) return mix(SEA1, SEA2, v - 1.0);
  if (v < 3.0) return mix(SEA2, SEA3, v - 2.0);
  return mix(SEA3, SEA4, v - 3.0);
}
vec3 sandRamp(float v) {
  v = clamp(v, 0.0, 1.0) * 3.0;
  if (v < 1.0) return mix(SAND0, SAND1, v);
  if (v < 2.0) return mix(SAND1, SAND2, v - 1.0);
  return mix(SAND2, SAND3, v - 2.0);
}
float hullSD(vec2 q) {
  float L = 22.0, Wd = 5.4, t = clamp(q.x / L, -1.0, 1.0);
  return max(abs(q.y) - Wd * (1.0 - t * t), abs(q.x) - L);
}
vec2 paddleSD(vec2 q, float ph) {
  float a = 1.5708 + sin(ph) * 0.55;
  vec2 dir = vec2(cos(a), sin(a)), c = vec2(0.5, 0.0);
  float shaft = segSD(q, c - dir * 13.0, c + dir * 13.0) - 0.7;
  mat2 r = rot(-a);
  vec2 l1 = r * (q - (c + dir * 13.5)), l2 = r * (q - (c - dir * 13.5));
  float blade = min(length(l1 / vec2(3.6, 1.6)) - 1.0, length(l2 / vec2(3.6, 1.6)) - 1.0) * 1.6;
  return vec2(shaft, blade);
}
float turtleSD(vec2 q, float ph, out float shellPart) {
  float shell = (length(q / vec2(9.5, 7.2)) - 1.0) * 7.2;
  float head = length(q - vec2(11.2, 0.0)) - 2.6;
  float stroke = sin(ph) * 0.38;
  vec2 fq = vec2(q.x - 3.2, abs(q.y) - 6.8);
  mat2 rf = rot(-0.55 + stroke);
  float frontFlip = (length((rf * fq) / vec2(2.1, 6.2)) - 1.0) * 2.1;
  vec2 bq = vec2(q.x + 7.2, abs(q.y) - 4.4);
  float backFlip = (length((rot(0.5) * bq) / vec2(1.6, 3.6)) - 1.0) * 1.6;
  shellPart = shell;
  return min(min(shell, head), min(frontFlip, backFlip));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  float t = uTime;
  vec2 gp = floor(p * (0.78 * max(uScale, 1.0)));
  float g1 = hash2(gp + 0.5), g2 = hash2(gp + 7.3), gAmt = uGrain;

  float s0 = mix(fieldS(uFA, p), fieldS(uFB, p), uMix);
  float s = s0 + (N(p, 700.0).r - 0.5) * 11.0;

  float wv = max(uWave, 0.05), lam = max(uSpacing, 8.0), shal = max(uShallow, 10.0);
  float along = N(p, 4200.0).b * 1.2;
  float u = t * uSpeed / lam + along, fu = fract(u), cyc = floor(u);

  vec2 gr = vec2(dFdx(s0), -dFdy(s0));
  vec2 nrm = length(gr) > 1e-4 ? normalize(gr) : vec2(0.0, 1.0);
  float sIn = mix(fieldS(uFA, p - nrm * 45.0), fieldS(uFB, p - nrm * 45.0), uMix);
  float sOut = mix(fieldS(uFA, p + nrm * 70.0), fieldS(uFB, p + nrm * 70.0), uMix);
  float energy = mix(ss(2.0, -18.0, sIn), 1.0, ss(15.0, 40.0, s)) * ss(25.0, 70.0, sOut);

  float shoreE = 0.0, sW = s;
  if (s < 4.0 && s > -uSigma * 0.78 - 12.0) {
    #define SF(q) mix(fieldS(uFA, q), fieldS(uFB, q), uMix)
    float fR = SF(p + vec2(10.0, 0.0)), fL = SF(p - vec2(10.0, 0.0)), fD = SF(p + vec2(0.0, 10.0)), fU = SF(p - vec2(0.0, 10.0));
    vec2 g10 = vec2(fR - fL, fD - fU);
    vec2 n10 = length(g10) > 1e-3 ? normalize(g10) : nrm;
    vec2 sp = p - n10 * s0;
    shoreE = ss(2.0, -18.0, SF(sp - n10 * 45.0)) * ss(25.0, 70.0, SF(sp + n10 * 70.0));
    sW = mix(s, (fR + fL + fD + fU) * 0.25 + (s - s0), ss(-2.0, -16.0, s));
  }

  vec3 col;
  if (s > 2.0) {
    float depth = pow(clamp(max(s - uShoal * 0.45, 0.0) / (shal * 1.3), 0.0, 1.0), 0.62);
    col = seaRamp(depth + (g1 - 0.5) * 0.08 * gAmt);

    // Organic coral reef patches in deeper turquoise lagoon (signature Maldives look)
    if (s > uShoal * 0.65) {
      vec2 rw = p + (N(p, 280.0).rg - 0.5) * 44.0;
      float reefMask = ss(0.62, 0.80, N(rw, 440.0).r * 0.68 + N(rw + 190.0, 165.0).g * 0.32);
      reefMask *= ss(uShoal * 0.65, uShoal * 1.45, s);
      float reefGrain = clamp(reefMask + (g1 - 0.5) * 0.16 * gAmt, 0.0, 1.0);
      col = mix(col, mix(col * 0.72, REEF_DARK, 0.46), reefGrain * 0.42);
    }

    // Dappled caustics & dual-grid sunlight sparkles
    vec2 drift = vec2(t * 2.0, t * 0.85);
    float deepK = ss(shal * 0.3, shal * 1.05, s);
    col *= 1.0 + (N(p + drift * 4.0, 1500.0).r - 0.5) * 0.07 * ss(0.0, uShoal + 40.0, s);
    float glitter = ss(0.32, 0.72, N(p + drift * 3.0, 520.0).g) * deepK;
    float spark = 0.0;
    for (int L = 0; L < 2; L++) {
      float fl = float(L), cs = L == 0 ? 23.0 : 37.0;
      vec2 q = rot(L == 0 ? 0.62 : -1.13) * p / cs + fl * 17.3;
      vec2 cell = floor(q), f = fract(q), seedc = cell + fl * 51.7 + uSeed * 0.1;
      if (hash2(seedc) > (L == 0 ? 0.12 : 0.17) * glitter) continue;
      vec2 c = 0.15 + 0.7 * vec2(hash2(seedc + 1.3), hash2(seedc + 2.9));
      float life = fract(t * (0.3 + 0.35 * hash2(seedc + 8.1)) + hash2(seedc + 5.7));
      float tw = ss(0.0, 0.1, life) * (1.0 - ss(0.2, 0.45, life));
      float r = 0.7 + 0.9 * hash2(seedc + 3.3);
      spark = max(spark, (1.0 - ss(r * 0.5, r * 1.5, length((f - c) * cs))) * tw);
    }
    col = mix(col, vec3(0.96, 1.0, 1.0), spark * 0.88);

    // Crystal clear shallows over pale coral sand
    float k = clamp(ss(uShoal * 0.15, uShoal * 1.25, s) + (g2 - 0.5) * 0.15 * gAmt, 0.0, 1.0);
    if (k < 1.0) {
      vec3 bed = mix(vec3(0.99, 0.95, 0.86), vec3(0.89, 0.94, 0.84), ss(0.0, uShoal, s));
      vec3 tint = mix(vec3(0.94, 1.00, 0.98), vec3(0.58, 0.94, 0.90), ss(0.0, uShoal * 0.9, s));
      col = mix(bed * tint, col, k);
    }
    col = mix(col, mix(sandRamp((g1 - 0.5) * 0.09 * gAmt), WETSAND, 0.55), 1.0 - ss(2.0, 36.0, s));

    // Dense tropical fish schools (10 tiny darting fish per school + seabed shadow)
    for (int si = 0; si < 8; si++) {
      if (float(si) >= uSchN) break;
      vec4 sc = uSchool[si];
      vec2 rel = p - sc.xy;
      if (dot(rel, rel) > 2200.0) continue;
      mat2 rs = rot(-sc.z);
      vec3 fCol = sc.w < 0.5 ? vec3(1.0, 0.54, 0.24) : (sc.w < 1.5 ? vec3(1.0, 0.88, 0.32) : vec3(0.88, 0.98, 1.0));
      for (int m = 0; m < 10; m++) {
        float fm = float(m);
        vec2 mOff = vec2(sin(fm * 2.3 + float(si)) * 22.0, cos(fm * 3.1 + float(si) * 1.7) * 16.0);
        mOff += vec2(sin(t * 2.8 + fm), cos(t * 2.3 + fm * 1.4)) * 2.8;
        vec2 fq = rs * (rel - mOff);
        vec2 fqs = rs * (rel - vec2(4.0, 6.0) - mOff);
        float dSh = (length(fqs / vec2(4.2, 1.7)) - 1.0) * 1.7;
        col = mix(col, col * vec3(0.58, 0.78, 0.82), ss(0.9, -0.6, dSh) * 0.45);
        float dF = (length(fq / vec2(4.2, 1.75)) - 1.0) * 1.75;
        col = mix(col, fCol, ss(0.6, -0.5, dF) * 0.92);
      }
    }

    // Sea turtles swimming slowly with seabed shadows
    for (int ti = 0; ti < 5; ti++) {
      if (float(ti) >= uTurtN) break;
      vec4 tr = uTurtle[ti];
      vec2 rel = p - tr.xy;
      if (dot(rel, rel) > 900.0) continue;
      float dummy;
      float dSh = turtleSD(rot(-tr.z) * (rel - vec2(6.0, 9.0)), tr.w, dummy);
      col = mix(col, col * vec3(0.56, 0.76, 0.80), ss(1.4, -1.2, dSh) * 0.55);
      float shPart;
      float dT = turtleSD(rot(-tr.z) * rel, tr.w, shPart);
      if (dT < 1.0) {
        vec3 tCol = shPart < 0.3 ? mix(vec3(0.22, 0.49, 0.38), vec3(0.32, 0.62, 0.46), ss(-4.0, 0.0, shPart)) : vec3(0.38, 0.66, 0.50);
        col = mix(col, tCol, ss(0.6, -0.6, dT) * 0.92);
      }
    }

    // Kayak seabed shadows + ripples + rolling surf waves
    float shadow = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uKayN) break;
      vec4 ky = uKay[i];
      vec2 q2 = rot(-ky.z) * (p - ky.xy - vec2(8.0, 13.0));
      vec2 pd = paddleSD(q2, ky.w);
      shadow = max(shadow, ss(1.6, -1.6, min(hullSD(q2), min(pd.x, pd.y))));
    }
    col = mix(col, col * vec3(0.62, 0.78, 0.84), shadow * 0.68);

    float rip = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 r = uRip[i]; if (r.w <= 0.0) continue;
      float dist = length(p - r.xy), rad = r.z * 80.0;
      rip = max(rip, (1.0 - ss(0.8, 2.0, abs(dist - rad))) * exp(-r.z * 1.4) * r.w);
      rip = max(rip, (1.0 - ss(0.6, 1.6, abs(dist - rad * 0.6))) * exp(-r.z * 1.8) * r.w * 0.6);
    }
    col = mix(col, FOAM, step(g2, rip * 0.95));

    float dd = s - 2.0, ph = (s + t * uSpeed) / lam + along, fr = fract(ph), dpx = min(fr, 1.0 - fr) * lam;
    float vis = (1.0 - ss(lam * 0.45, lam * 1.35, s)) * ss(0.0, 4.0, dd) * energy;
    float brk = 1.0 - ss(8.0, 55.0, s), cw = wv * (1.0 + 0.8 * brk);
    float crest = (1.0 - ss(0.7 * cw, 1.9 * cw, dpx)) * vis * (0.55 + 0.4 * brk);
    float crestSpray = exp(-fr * lam / (7.0 * cw)) * vis * (0.25 + 0.4 * brk);
    float spray = exp(-dd / (6.0 * wv)) * exp(-fu * 4.5) * ss(0.0, 0.04, fu) * energy * 0.45;
    col = mix(col, FOAM, max(crest, step(g2, max(spray, crestSpray))));
  } else {
    float wet = ss(-7.0 - 3.0 * shoreE, 1.0, s) * 0.2;
    col = mix(sandRamp((g1 - 0.5) * 0.09 * gAmt), WETSAND, wet * 3.0);
    col *= 1.0 - 0.025 * ss(0.4, 0.8, N(p, 900.0).r) * (1.0 - wet);
  }

  // 3-layer surf runup & Worley foam lace on coral sand
  float reachBase = min(uRunup * 0.25 * shoreE * (0.85 + 0.3 * N(p, 900.0).g), uSigma * 0.78);
  float wk = (1.0 - ss(2.0, 38.0, s)) * mix(1.0, energy, ss(2.0, 10.0, s));
  if ((s < 4.0 && reachBase > 0.5) || (s >= 4.0 && wk > 0.01)) {
    float onSand = step(s, 4.0);
    vec2 wl = worley((p - nrm * fu * 8.0) / 7.0);
    float laceNet = (1.0 - ss(0.03, 0.1, wl.y - wl.x)) * ss(0.4, 0.62, N(p + vec2(t * 2.0, 0.0), 120.0).g);
    float wetMem = 0.0, filmA = 0.0;
    vec4 layers[3];
    for (int j = 0; j < 3; j++) {
      float a = fu + float(j), amp = reachBase * (0.5 + 0.5 * hash(vec2(cyc - float(j), 3.7)));
      float front = a < 0.45 ? mix(3.0, -amp, 1.0 - pow(1.0 - a / 0.45, 2.2)) : mix(-amp, 3.0, ss(0.45, 1.4, a));
      wetMem = max(wetMem, ss(-amp - 4.0, -amp + 12.0, sW) * (1.0 - ss(0.45, 2.8, a)) * ss(0.2, 0.45, a));
      float alpha = a < 0.45 ? 0.42 : 0.42 * (1.0 - ss(0.45, 1.4, a));
      float feather = 1.0 + 16.0 * ss(0.45, 1.1, a);
      filmA = max(filmA, ss(front - 1.0, front + feather, sW) * alpha * 1.6);
      layers[j] = vec4(front, a, amp, feather);
    }
    col = mix(col, WETSAND * 0.97, wetMem * 0.18 * wk);
    col = mix(col, mix(col * vec3(0.98, 0.96, 0.91), WETSAND, 0.6), filmA * wk);
    for (int j = 2; j >= 0; j--) {
      float front = layers[j].x, a = layers[j].y, cov = ss(front - 1.0, front + layers[j].w, sW);
      col = mix(col, FOAM, laceNet * cov * ss(0.4, 0.6, a) * (1.0 - ss(0.7, 1.4, a)) * wk * 0.75);
      float edgeK = a < 0.45 ? 1.0 : 1.0 - ss(0.45, 1.05, a), d = sW - front;
      float lineE = (1.0 - ss(0.8 * wv, 1.9 * wv, abs(d - 0.9 * wv))) * edgeK * onSand;
      float sprayE = exp(-max(d, 0.0) / (5.0 * wv)) * cov * edgeK * 0.5 * onSand;
      col = mix(col, FOAM, max(lineE * 0.95, step(g1, sprayE)));
    }
  }

  // Kayaks
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uKayN) break;
    vec4 k = uKay[i]; vec2 q = rot(-k.z) * (p - k.xy);
    if (dot(q, q) > 900.0) continue;
    float sd = hullSD(q); vec2 pd = paddleSD(q, k.w);
    vec3 kc = col; float mh = ss(0.7, -0.7, sd);
    if (mh > 0.0) {
      float tt = clamp(q.x / 22.0, -1.0, 1.0), wd = 5.4 * (1.0 - tt * tt);
      vec3 hull = mix(vec3(0.98, 0.48, 0.24), vec3(1.0, 0.72, 0.46), 1.0 - ss(0.2, 0.7, abs(q.y) / max(wd, 0.5)));
      hull = mix(hull, vec3(0.30, 0.24, 0.20), 1.0 - ss(0.0, 0.6, length((q - vec2(-1.0, 0.0)) / vec2(6.0, 2.8)) - 1.0));
      kc = mix(kc, hull, mh);
    }
    kc = mix(kc, vec3(0.98, 0.85, 0.22), ss(0.5, -0.5, length(q - vec2(-1.5, 0.0)) - 3.3));
    kc = mix(kc, vec3(0.22, 0.17, 0.16), ss(0.5, -0.5, length(q - vec2(0.2, 0.0)) - 2.0));
    kc = mix(kc, vec3(0.28, 0.24, 0.26), ss(0.5, -0.5, pd.x));
    kc = mix(kc, vec3(0.96, 0.96, 0.96), ss(0.5, -0.5, pd.y));
    col = kc;
  }

  // Seabirds
  for (int i = 0; i < 8; i++) {
    if (float(i) >= uBirdN) break;
    vec4 b = uBird[i]; vec2 d0 = p - b.xy, d1 = d0 - vec2(34.0, 55.0);
    if (dot(d1, d1) < 400.0) { vec3 g = gullSD(rot(-b.z) * d1, b.w); col = mix(col, col * vec3(0.70, 0.76, 0.84), ss(1.8, -1.8, min(g.x, g.y)) * 0.26); }
    if (dot(d0, d0) < 400.0) {
      vec3 g = gullSD(rot(-b.z) * d0, b.w);
      vec3 wingC = mix(vec3(0.84, 0.88, 0.92), vec3(0.20, 0.22, 0.26), ss(0.72, 0.8, g.z));
      col = mix(col, wingC, ss(0.6, -0.6, g.y));
      col = mix(col, vec3(0.99, 0.99, 0.98), ss(0.6, -0.6, g.x));
    }
  }

  col *= 1.0 + (g2 - 0.5) * 0.032 * gAmt;
  o = vec4(col, 1.0);
}`;

  const ripBuf = new Float32Array(24), kayBuf = new Float32Array(16), birdBuf = new Float32Array(32);
  const schBuf = new Float32Array(32), turtBuf = new Float32Array(20);
  let kayaks = [], birds = [], schools = [], turtles = [], lure = null;
  let mainPR = null, palmPR = null;

  function pickWater(api, minS) {
    for (let t = 0; t < 400; t++) {
      const x = 60 + Math.random() * Math.max(80, api.W - 120), y = 60 + Math.random() * Math.max(80, api.H - 150);
      if (api.targetS(x, y) > minS && api.curS(x, y) > minS * 0.7) return { x, y };
    }
    return null;
  }

  function syncEntities(api) {
    const wantK = Math.max(0, Math.min(4, Math.round(Number(api.P.kayaks ?? 2))));
    while (kayaks.length > wantK) kayaks.pop();
    while (kayaks.length < wantK) { const p = pickWater(api, 130); if (!p) break; kayaks.push({ x: p.x, y: p.y, h: Math.random() * 6.28, v: 9 + Math.random() * 3, ph: Math.random() * 6 }); }

    const wantB = Math.max(0, Math.min(8, Math.round(Number(api.P.birds ?? 3))));
    while (birds.length > wantB) birds.pop();
    while (birds.length < wantB) birds.push({ x: Math.random() * api.W, y: Math.random() * api.H, h: Math.random() * 6.28, v: 38 + Math.random() * 14, ph: Math.random() * 6, mode: 0, modeT: 3 });

    const wantS = Math.max(0, Math.min(8, Math.round(Number(api.P.fishSchools ?? 4))));
    while (schools.length > wantS) schools.pop();
    while (schools.length < wantS) { const p = pickWater(api, 95); if (!p) break; schools.push({ x: p.x, y: p.y, h: Math.random() * 6.28, col: schools.length % 3 }); }

    const wantT = Math.max(0, Math.min(5, Math.round(Number(api.P.turtles ?? 2))));
    while (turtles.length > wantT) turtles.pop();
    while (turtles.length < wantT) { const p = pickWater(api, 105); if (!p) break; turtles.push({ x: p.x, y: p.y, h: Math.random() * 6.28, ph: Math.random() * 6.28 }); }
  }

  function steerInWater(list, idx, api, dt, speed, minDepth, minKeep) {
    const ent = list[idx];
    const ax = ent.x + Math.cos(ent.h) * 65, ay = ent.y + Math.sin(ent.h) * 65;
    if (ax < 40 || ay < 40 || ax > api.W - 40 || ay > api.H - 80 || api.curS(ax, ay) < minDepth || api.targetS(ax, ay) < minDepth) {
      const gx = api.targetS(ent.x + 10, ent.y) - api.targetS(ent.x - 10, ent.y);
      const gy = api.targetS(ent.x, ent.y + 10) - api.targetS(ent.x, ent.y - 10);
      const want = Math.atan2(gy + (api.H * 0.5 - ent.y) * 0.015, gx + (api.W * 0.5 - ent.x) * 0.015);
      ent.h += Math.atan2(Math.sin(want - ent.h), Math.cos(want - ent.h)) * Math.min(1, dt * 1.8);
    } else {
      ent.h += Math.sin(performance.now() * 0.0005 + ent.x * 0.01) * 0.25 * dt;
    }
    ent.x += Math.cos(ent.h) * speed * dt;
    ent.y += Math.sin(ent.h) * speed * dt;
    if (api.curS(ent.x, ent.y) < minKeep || api.targetS(ent.x, ent.y) < minKeep) {
      const np = pickWater(api, minDepth);
      if (np) { ent.x = np.x; ent.y = np.y; ent.h = Math.random() * 6.28; } else list.splice(idx, 1);
    }
  }

  LexDeskGL.create({
    defaults: { sigma: 85, warp: 34, shoal: 120, shallow: 280, palms: 5, fishSchools: 4, turtles: 2, kayaks: 2, birds: 3, speed: 24, runup: 115, grain: 0.7, wave: 1.5, spacing: 115 },
    init(api) {
      const fullFS = api.GLSL_COMMON + FS_BODY;
      mainPR = api.compileProgram(fullFS);
      if (typeof BEACH_PALM_FS !== 'undefined') {
        palmPR = api.compileProgram(fullFS.slice(0, fullFS.indexOf('void main() {')) + BEACH_PALM_FS, BEACH_PALM_VS);
      }
      syncEntities(api);
    },
    onFieldChanged(api) { syncEntities(api); },
    onSettings(api) { syncEntities(api); },
    onReseed(api) { kayaks = []; schools = []; turtles = []; syncEntities(api); },
    onClick(x, y, api) { if (api.curS(x, y) > 10) lure = { x, y, until: performance.now() + 6000 }; },
    render(api, now, tSec, dt) {
      if (lure && now > lure.until) lure = null;
      syncEntities(api);
      for (let i = kayaks.length - 1; i >= 0; i--) { const k = kayaks[i]; k.ph += dt * 2.4; steerInWater(kayaks, i, api, dt, k.v * (0.75 + 0.25 * Math.abs(Math.sin(k.ph))), 125, 50); }
      for (let i = schools.length - 1; i >= 0; i--) {
        const s = schools[i];
        if (lure) { const d = Math.atan2(lure.y - s.y, lure.x - s.x) - s.h; s.h += Math.atan2(Math.sin(d), Math.cos(d)) * dt * 2.2; }
        steerInWater(schools, i, api, dt, lure ? 36 : 16, 85, 55);
      }
      for (let i = turtles.length - 1; i >= 0; i--) { const tr = turtles[i]; tr.ph += dt * 1.9; steerInWater(turtles, i, api, dt, 8.5, 95, 55); }
      birds.forEach(b => {
        if ((b.modeT -= dt) <= 0) { b.mode = Math.random() < 0.45 ? (Math.random() < 0.5 ? -1 : 1) : 0; b.modeT = 4 + Math.random() * 5; }
        if (b.x < -80 || b.x > api.W + 80 || b.y < -80 || b.y > api.H + 80) {
          const d = Math.atan2(api.H * 0.5 - b.y, api.W * 0.5 - b.x) - b.h;
          b.h += Math.atan2(Math.sin(d), Math.cos(d)) * dt * 1.3;
        } else b.h += b.mode * 0.45 * dt;
        b.ph = (b.ph + dt * 7.5) % 6.283;
        b.x += Math.cos(b.h) * b.v * dt; b.y += Math.sin(b.h) * b.v * dt;
      });

      api.packRipples(now, ripBuf);
      kayBuf.fill(0); kayaks.forEach((k, i) => kayBuf.set([k.x, k.y, k.h, k.ph], i * 4));
      birdBuf.fill(0); birds.forEach((b, i) => birdBuf.set([b.x, b.y, b.h, 0.72 + 0.28 * Math.cos(b.ph)], i * 4));
      schBuf.fill(0); schools.forEach((s, i) => schBuf.set([s.x, s.y, s.h, s.col], i * 4));
      turtBuf.fill(0); turtles.forEach((tr, i) => turtBuf.set([tr.x, tr.y, tr.h, tr.ph], i * 4));

      const configurePass = (nowMs, pass) => {
        const { U } = pass;
        api.bindBaseUniforms(pass, nowMs);
        const gl = api.gl, P = api.P;
        gl.uniform1f(U.uSpeed, Number(P.speed ?? 24)); gl.uniform1f(U.uRunup, Number(P.runup ?? 115));
        gl.uniform1f(U.uShallow, Number(P.shallow ?? 280)); gl.uniform1f(U.uShoal, Number(P.shoal ?? 120));
        gl.uniform1f(U.uGrain, Number(P.grain ?? 0.7)); gl.uniform1f(U.uWave, Number(P.wave ?? 1.5));
        gl.uniform1f(U.uSigma, Number(P.sigma ?? 85)); gl.uniform1f(U.uSpacing, Number(P.spacing ?? 115));
        gl.uniform1f(U.uKayN, kayaks.length); gl.uniform4fv(U.uKay, kayBuf);
        gl.uniform4fv(U.uRip, ripBuf);
        gl.uniform1f(U.uBirdN, birds.length); gl.uniform4fv(U.uBird, birdBuf);
        if (U.uSchN !== undefined) { gl.uniform1f(U.uSchN, schools.length); gl.uniform4fv(U.uSchool, schBuf); }
        if (U.uTurtN !== undefined) { gl.uniform1f(U.uTurtN, turtles.length); gl.uniform4fv(U.uTurtle, turtBuf); }
      };

      configurePass(now, mainPR);
      api.gl.drawArrays(api.gl.TRIANGLES, 0, 3);
      if (palmPR && typeof drawMaldivesPalms === 'function') drawMaldivesPalms(now, palmPR, configurePass);
    }
  });
})();
