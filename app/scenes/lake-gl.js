// LexDesk WebGL2 Scene: Lake (Озеро)
// Watercolor grassy banks + sculpted ochre shoreline rim + faceted underwater pebbles + crisp volumetric cloud reflections.
(function () {
  'use strict';

  const FS_BODY = `
uniform float uShoal, uDepth, uFlow;
uniform vec4 uRip[6];

const vec3 G_LIGHT = vec3(0.77, 0.84, 0.50), G_MID = vec3(0.65, 0.77, 0.42), G_DEEP = vec3(0.54, 0.69, 0.36);
const vec3 INK = vec3(0.26, 0.40, 0.19);
const vec3 RIM_LIGHT = vec3(0.76, 0.65, 0.36), RIM_DARK = vec3(0.42, 0.36, 0.20);
const vec3 LAKE_SHALLOW = vec3(0.03, 0.73, 0.75), LAKE_MID = vec3(0.04, 0.65, 0.66), LAKE_DEEP = vec3(0.05, 0.56, 0.55);

float grassInk(vec2 p) {
  const vec2 G = vec2(12.0, 6.0);
  vec2 c0 = floor(p / G);
  float ink = 0.0;
  for (int j = -1; j <= 1; j++) {
    vec2 c = c0 + vec2(0.0, float(j)), cp = (c + 0.5) * G;
    float h = hash2(c + 3.1);
    float dens = 0.75 * ss(0.42, 0.72, N(cp, 900.0).r) * ss(0.35, 0.6, N(cp + 50.0, 380.0).g) + 0.02;
    if (h > dens) continue;
    float ang = (N(cp, 1400.0).g - 0.5) * 0.65 + (hash2(c + 7.7) - 0.5) * 0.28;
    float len = 2.5 + 3.0 * hash2(c + 1.9);
    vec2 ctr = cp + (vec2(hash2(c + 4.3), hash2(c + 5.9)) - 0.5) * vec2(2.0, 3.0);
    vec2 dir = vec2(cos(ang), sin(ang)) * len;
    ink = max(ink, (1.0 - ss(0.2, 0.9, segSD(p, ctr - dir, ctr + dir))) * (0.35 + 0.45 * hash2(c + 9.1)));
  }
  return ink;
}

// Faceted painted underwater stones in clear lake shallows (matching lake.webp)
vec4 paintedStones(vec2 p) {
  const float CS = 54.0;
  vec2 cell0 = floor(p / CS);
  float bestA = 0.0;
  vec3 bestC = vec3(0.0);
  for (int jy = -1; jy <= 1; jy++) for (int jx = -1; jx <= 1; jx++) {
    vec2 cid = cell0 + vec2(float(jx), float(jy));
    float pick = hash2(cid + uSeed * 0.3);
    if (pick > 0.34) continue;
    vec2 ctr = (cid + 0.22 + 0.56 * vec2(hash2(cid + 4.1), hash2(cid + 9.7))) * CS;
    float rad = mix(7.0, 22.0, pow(hash2(cid + 13.3), 1.5));
    vec2 q = rot(hash2(cid + 2.7) * 6.283) * (p - ctr);
    q.y *= 1.22;
    // 6-sided chiseled watercolor polygon stone
    float poly = -1e5;
    for (int k = 0; k < 6; k++) {
      float a = float(k) * 1.0472 + hash2(cid + float(k) * 5.1) * 0.32;
      float rFace = rad * (0.78 + 0.28 * hash2(cid + float(k) * 11.7));
      poly = max(poly, dot(q, vec2(cos(a), sin(a))) - rFace);
    }
    float mask = ss(0.8, -0.8, poly);
    if (mask > bestA) {
      float facet = ss(-1.5, 1.5, q.x * 0.65 + q.y * 0.75);
      bestC = mix(vec3(0.08, 0.76, 0.80), vec3(0.02, 0.52, 0.58), facet);
      bestA = mask * (0.45 + 0.3 * hash2(cid + 19.9));
    }
  }
  return vec4(bestC, bestA);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  float t = uTime;
  float g1 = hash2(floor(p * (0.8 * max(uScale, 1.0))) + 0.5);

  float s0 = mix(fieldS(uFA, p), fieldS(uFB, p), uMix);
  float s = s0 + (N(p, 520.0).r - 0.5) * 14.0 + (N(p, 140.0).g - 0.5) * 3.5;

  vec3 col;
  if (s < 1.8) {
    // Watercolor meadow shore
    float w1 = N(p, 1900.0).b, w2 = N(p + 311.0, 650.0).g;
    col = mix(G_MID, G_LIGHT, ss(0.3, 0.75, w1 * 0.7 + w2 * 0.3));
    col = mix(col, G_DEEP, ss(0.45, 0.85, N(p + 977.0, 1300.0).r) * 0.42);
    col *= 1.0 + 0.05 * (0.5 - (p.x + p.y) / (uRes.x + uRes.y));
    col = mix(col, INK, grassInk(p) * 0.72 * ss(-4.0, -14.0, s));

    // Sculpted 3D ochre-earth shoreline bank rim (signature lake.webp border)
    float bankBand = ss(-7.5, -4.2, s);
    if (bankBand > 0.001) {
      float ridge = 1.0 - abs((s + 1.4) / 3.2);
      vec3 bankCol = mix(RIM_DARK, RIM_LIGHT, clamp(ridge * 1.15 + (N(p, 90.0).r - 0.5) * 0.25, 0.0, 1.0));
      bankCol = mix(bankCol, vec3(0.30, 0.26, 0.14), ss(0.3, 1.8, s));
      col = mix(col, bankCol, bankBand);
    }
  } else {
    // Clear emerald-turquoise lake water
    float uD = clamp((s - 2.0) / max(uDepth, 80.0), 0.0, 1.0);
    col = uD < 0.45 ? mix(LAKE_SHALLOW, LAKE_MID, uD / 0.45) : mix(LAKE_MID, LAKE_DEEP, (uD - 0.45) / 0.55);
    col *= 1.0 + (N(p + vec2(t * uFlow * 6.0, t * uFlow * 2.0), 1100.0).r - 0.5) * 0.06;

    // Painted underwater stones visible through crystal shallows
    float visStone = 1.0 - ss(uShoal * 0.25, uShoal * 1.15, s);
    if (visStone > 0.01) {
      vec4 st = paintedStones(p);
      col = mix(col, st.rgb, st.a * visStone * ss(3.0, 9.0, s));
    }

    // Concentric fine shoreline water-contour lines (matching lake.webp)
    float contourFade = (1.0 - ss(12.0, min(uShoal * 1.1, 135.0), s)) * ss(3.0, 8.0, s);
    if (contourFade > 0.01) {
      float wave = sin(s * 0.68 - t * uFlow * 1.3 + N(p, 260.0).g * 2.2);
      float line = ss(0.76, 0.96, wave) * contourFade * 0.22;
      col = mix(col, vec3(0.36, 0.88, 0.89), line);
    }

    // Soft underwater drop shadow right along the grassy ochre bank
    float bankShadow = (1.0 - ss(1.8, 12.5, s)) * 0.28;
    col *= 1.0 - bankShadow;

    // Crisp sky-cloud reflections on open lake surface (using uCirc volumetric puffs!)
    float waterClip = ss(2.2, 5.5, s);
    vec2 rp = p + vec2(sin(p.y * 0.055 + t * uFlow * 1.6), cos(p.x * 0.045 - t * uFlow * 1.2)) * (1.4 * uFlow);
    vec4 fc = vec4(0.0, -1e9, 0.0, 0.0);
    float cd = cloudDist(rp, true, fc);
    if (cd < 1.5) {
      float hi = cd > -19.0 ? ss(-1.0, 1.0, cloudDistSimple(rp + vec2(-12.0, -16.0))) : 0.0;
      vec3 reflBody = fc.y > -1e8 ? mix(vec3(0.64, 0.88, 0.90), vec3(0.50, 0.80, 0.83), fc.w * 0.65) : vec3(0.58, 0.85, 0.87);
      vec3 reflCol = mix(reflBody, vec3(0.84, 0.96, 0.97), hi * 0.85);
      col = mix(col, reflCol, ss(1.2, -1.2, cd) * 0.78 * waterClip);
    }

    // Interactive water ripples
    float rip = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 r = uRip[i]; if (r.w <= 0.0) continue;
      float dist = length(p - r.xy), rad = r.z * 78.0;
      rip = max(rip, (1.0 - ss(0.8, 2.0, abs(dist - rad))) * exp(-r.z * 1.4) * r.w);
      rip = max(rip, (1.0 - ss(0.6, 1.6, abs(dist - rad * 0.6))) * exp(-r.z * 1.8) * r.w * 0.55);
    }
    col = mix(col, vec3(0.86, 0.98, 0.99), rip * 0.68);
  }

  col *= 1.0 + (g1 - 0.5) * 0.032;
  o = vec4(col, 1.0);
}`;

  const ripBuf = new Float32Array(24);
  let mainPR = null;

  LexDeskGL.create({
    iconClouds: false, // Clouds only reflect in the open lake water, grass stays around icons!
    defaults: { sigma: 82, warp: 30, shoal: 115, depth: 260, flow: 1.0, clouds: 4, edge: -9999 },
    init(api) {
      mainPR = api.compileProgram(api.GLSL_COMMON + api.GLSL_CLOUDS + FS_BODY);
      api.stepClouds(0.016, Math.round(Number(api.P.clouds ?? 4)));
    },
    render(api, now, tSec, dt) {
      const wantClouds = Math.max(0, Math.min(10, Math.round(Number(api.P.clouds ?? 4))));
      api.stepClouds(dt, wantClouds);
      api.uploadCircles(tSec);
      api.packRipples(now, ripBuf);

      api.bindBaseUniforms(mainPR, now);
      const { U } = mainPR, gl = api.gl, P = api.P;
      gl.uniform1f(U.uShoal, Number(P.shoal ?? 115));
      gl.uniform1f(U.uDepth, Number(P.depth ?? 260));
      gl.uniform1f(U.uFlow, Number(P.flow ?? 1.0));
      gl.uniform4fv(U.uRip, ripBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  });
})();
