/**
 * 3D visuals: raymarched scenes in WebGL 1 fragment shaders (GLSL ES 1.0), original code inspired
 * by the look of classic 90s landscape renderers (fractal terrain, chrome spheres, water, haze)
 * and Frutiger Aero (glossy, sky-blue, green, light). Every scene "breathes" with the music:
 * uBass / uMid / uHigh are 0…1 band levels, uPulse is 1 on the beat and decays to the next.
 */

import type { Scene } from './scene';

export const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** shared uniforms and helpers: noise, fbm, the Aero sky, a look-at camera (prepended to every scene) */
export const COMMON = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uBass, uMid, uHigh, uLevel, uPulse, uBeat, uHue;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
vec3 sunDir() { return normalize(vec3(-0.4, 0.35 + 0.05 * sin(uTime * 0.05), 0.8)); }
/* Frutiger Aero sky: deep blue zenith, cyan middle, pale horizon, warm sun with a beat glow */
vec3 aeroSky(vec3 rd) {
  float y = max(rd.y, 0.0);
  vec3 col = mix(vec3(0.78, 0.93, 1.0), vec3(0.06, 0.38, 0.86), pow(y, 0.55));
  float s = max(dot(rd, sunDir()), 0.0);
  col += vec3(1.0, 0.92, 0.75) * (pow(s, 600.0) * 5.0 + pow(s, 14.0) * 0.35 * (1.0 + uPulse));
  return col;
}
/* soft cloud layer on a plane high above */
vec3 clouds(vec3 ro, vec3 rd, vec3 col) {
  if (rd.y <= 0.01) return col;
  vec2 p = ro.xz + rd.xz * ((60.0 - ro.y) / rd.y);
  float c = smoothstep(0.45, 0.85, fbm(p * 0.012 + vec2(uTime * 0.01, 0.0)));
  return mix(col, vec3(1.0), c * smoothstep(0.0, 0.25, rd.y) * 0.85);
}
mat3 lookAt(vec3 ro, vec3 ta) {
  vec3 f = normalize(ta - ro);
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
  return mat3(r, cross(f, r), f);
}
vec3 hue2rgb(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
/* GLSL ES 1.0 has no transpose() */
mat3 transpose3(mat3 m) { return mat3(m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]); }
vec2 uv() { return (gl_FragCoord.xy - 0.5 * uRes) / uRes.y; }
`;

const BRYCE = `
/* Bryce Valley: fractal mountains, a mirror lake with a waterfront skyline of glass towers, a floating
   chrome sphere, lit cumulus, sun halo and lens flare, aerial haze */
float byTerrain(vec2 p) {
  float h = fbm(p * 0.045) * 16.0 * (0.85 + 0.3 * uBass) - 3.0 + noise(p * 0.4) * 0.6;
  return mix(h, -2.5, smoothstep(14.0, 28.0, p.x)); // the lake on the right, where the city stands
}
vec3 byTerrainNormal(vec2 p) {
  float e = 0.15;
  return normalize(vec3(byTerrain(p - vec2(e, 0.0)) - byTerrain(p + vec2(e, 0.0)), 2.0 * e, byTerrain(p - vec2(0.0, e)) - byTerrain(p + vec2(0.0, e))));
}
/* skyline: towers in a grid across the lake, x 40-80, repeating along z */
const float BY_CELL = 8.0;
vec4 byTower(vec2 cell) {
  float h = hash(cell + 3.1);
  if (h < 0.3 || cell.x < 0.0 || cell.x > 4.0) return vec4(0.0);
  float height = (8.0 + pow(hash(cell + 7.7), 1.4) * 34.0 + cell.x * 3.0) * (1.0 + uBass * 0.12);
  return vec4(1.5 + hash(cell + 1.3) * 1.2, height, 1.5 + hash(cell + 5.9) * 1.2, h);
}
float byCity(vec3 p, out vec2 cellOut) {
  vec2 q = vec2(p.x - 40.0, p.z);
  vec2 cell = floor(q / BY_CELL);
  vec2 local = q - (cell + 0.5) * BY_CELL;
  cellOut = cell;
  vec4 t = byTower(cell);
  if (t.y <= 0.0) return 1e3;
  vec3 d = abs(vec3(local.x, p.y - t.y * 0.5 + 2.5, local.y)) - vec3(t.x, t.y * 0.5, t.z);
  // a setback crown on the taller towers: the 90s stepped-skyscraper silhouette
  vec3 d2 = abs(vec3(local.x, p.y - t.y - 1.5, local.y)) - vec3(t.x * 0.6, 2.0, t.z * 0.6);
  float box = min(max(d.x, max(d.y, d.z)), 0.0) + length(max(d, 0.0));
  if (t.y > 22.0) box = min(box, min(max(d2.x, max(d2.y, d2.z)), 0.0) + length(max(d2, 0.0)));
  return box;
}
/* how far a ray may step without skipping into the next cell's tower */
float byCellStep(vec3 p) {
  vec2 local = mod(vec2(p.x - 40.0, p.z), BY_CELL) - BY_CELL * 0.5;
  return BY_CELL * 0.5 - max(abs(local.x), abs(local.y)) + 0.1;
}
vec3 byCityNormal(vec3 p) {
  vec2 c; float e = 0.01;
  return normalize(vec3(byCity(p + vec3(e, 0, 0), c) - byCity(p - vec3(e, 0, 0), c), byCity(p + vec3(0, e, 0), c) - byCity(p - vec3(0, e, 0), c), byCity(p + vec3(0, 0, e), c) - byCity(p - vec3(0, 0, e), c)));
}
/* Bryce sky: deep gradient, warm horizon, big sun halo, lit puffy cumulus */
vec3 bySky(vec3 ro, vec3 rd) {
  vec3 col = aeroSky(rd);
  float s = max(dot(rd, sunDir()), 0.0);
  col += vec3(1.0, 0.75, 0.45) * pow(1.0 - max(rd.y, 0.0), 6.0) * 0.18; // warm horizon glow
  col += vec3(1.0, 0.9, 0.7) * pow(s, 4.0) * 0.18;                       // wide halo
  if (rd.y > 0.01) {
    vec2 p = ro.xz + rd.xz * ((70.0 - ro.y) / rd.y);
    vec2 w = p * 0.010 + vec2(uTime * 0.012, 0.0);
    float c = smoothstep(0.42, 0.78, fbm(w));
    float lit = smoothstep(0.42, 0.78, fbm(w + sunDir().xz * 0.03)); // sample toward the sun: shaded undersides
    vec3 cloud = mix(vec3(0.62, 0.70, 0.82), vec3(1.0, 0.98, 0.95), clamp(1.0 - (lit - c) * 3.0, 0.0, 1.0));
    col = mix(col, cloud + vec3(1.0, 0.85, 0.6) * pow(s, 8.0) * 0.4, c * smoothstep(0.0, 0.3, rd.y) * 0.9);
  }
  return col;
}
vec3 byGlass(vec3 p, vec3 rd, vec3 n, vec2 cell) {
  // glossy aqua glass with a white window grid; reflects the sky; windows glint on the beat
  float tint = hash(cell + 9.2);
  vec3 base = mix(vec3(0.10, 0.45, 0.62), vec3(0.20, 0.62, 0.58), tint);
  vec2 g = abs(n.x) > 0.5 ? vec2(p.z, p.y) : vec2(p.x, p.y);
  float mull = max(step(0.86, fract(g.x * 0.8)), step(0.8, fract(g.y * 0.6)));
  vec3 r = reflect(rd, n);
  float fres = 0.25 + 0.75 * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
  vec3 col = mix(base, bySky(p, r), fres * 0.8);
  col = mix(col, vec3(0.92, 0.97, 1.0), mull * 0.55);
  col += vec3(1.0, 0.95, 0.8) * pow(max(dot(r, sunDir()), 0.0), 40.0) * 0.9;
  float glint = step(0.93, hash(floor(g * vec2(0.8, 0.6)) + cell * 3.7)) * (1.0 - mull);
  col += vec3(0.7, 0.95, 1.0) * glint * uPulse * 0.6;
  col *= 0.72 + 0.4 * max(dot(n, sunDir()), 0.0); // sun side vs shade side
  if (n.y > 0.5) col = vec3(0.88, 0.94, 0.98); // roof caps
  return col;
}
vec3 byTerrainShade(vec3 pos) {
  vec3 n = byTerrainNormal(pos.xz);
  float slope = n.y;
  vec3 col = mix(vec3(0.46, 0.43, 0.41), vec3(0.20, 0.56, 0.30), smoothstep(0.65, 0.9, slope));
  col = mix(vec3(0.86, 0.81, 0.62), col, smoothstep(0.2, 1.2, pos.y));
  col = mix(col, vec3(0.97), smoothstep(7.0, 9.5, pos.y + noise(pos.xz) * 1.5) * smoothstep(0.55, 0.8, slope));
  float dif = max(dot(n, sunDir()), 0.0);
  return col * (0.28 + 0.95 * dif) + vec3(0.06, 0.09, 0.13);
}
void main() {
  vec2 q = uv();
  float t = uTime * 0.6;
  vec3 ro = vec3(sin(t * 0.13) * 6.0 + 4.0, 13.0 + sin(t * 0.21) * 1.5 + uPulse * 0.25, t * 6.0);
  ro.y = max(ro.y, byTerrain(ro.xz) + 4.0);
  vec3 ta = ro + vec3(sin(t * 0.13 + 0.6) * 4.0 + 7.0, -3.0, 12.0);
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, 1.5));
  vec3 col = bySky(ro, rd);
  // march terrain and towers together
  float d = 0.5, tHit = 1e9;
  int what = 0; // 1 terrain, 2 tower
  vec2 cell = vec2(0.0);
  for (int i = 0; i < 110; i++) {
    vec3 p = ro + rd * d;
    float ht = p.y - byTerrain(p.xz);
    vec2 c;
    float hc = byCity(p, c);
    if (ht < 0.02 * d) { tHit = d; what = 1; break; }
    if (hc < 0.01 * d) { tHit = d; what = 2; cell = c; break; }
    d += max(0.12, min(ht * 0.45, min(hc, byCellStep(p)) * 0.9));
    if (d > 200.0) break;
  }
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  // the chrome sphere, hovering ahead and breathing with the beat
  vec3 sc = ro + vec3(sin(t * 0.13 + 0.6) * 5.0 + 1.0, -1.5 + sin(uTime * 0.8) * 0.6, 22.0);
  float sr = 2.4 + uPulse * 0.25 + uBass * 0.4;
  vec3 oc = ro - sc;
  float b = dot(oc, rd), cc = dot(oc, oc) - sr * sr, disc = b * b - cc;
  float tS = disc > 0.0 ? -b - sqrt(disc) : 1e9;
  if (tS > 0.0 && tS < tHit && tS < tW) {
    vec3 p = ro + rd * tS;
    vec3 n = normalize(p - sc);
    vec3 r = reflect(rd, n);
    col = mix(bySky(p, r), vec3(0.25, 0.45, 0.4), smoothstep(0.0, -0.3, r.y)) * 0.95;
    col += pow(max(dot(r, sunDir()), 0.0), 60.0) * 1.5;
    tHit = tS;
  } else if (tW < tHit) {
    // the lake: ripples, fresnel, and the skyline mirrored in it
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * 0.6 + uTime * 0.3;
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.08 * (1.0 + uHigh), 1.0, (noise(w + 7.3) - 0.5) * 0.08 * (1.0 + uHigh)));
    vec3 r = reflect(rd, n);
    vec3 refl = bySky(p, r);
    float rd2 = 0.2;
    for (int i = 0; i < 48; i++) {
      vec2 c;
      vec3 rp = p + r * rd2;
      float h = byCity(rp, c);
      if (h < 0.02) { refl = byGlass(rp, r, byCityNormal(rp), c) * 0.85; break; }
      rd2 += max(0.1, min(h, byCellStep(rp)));
      if (rd2 > 120.0) break;
    }
    float fres = 0.25 + 0.75 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    col = mix(vec3(0.02, 0.2, 0.28), refl, fres);
    tHit = tW;
  } else if (what == 2) {
    vec3 p = ro + rd * tHit;
    col = byGlass(p, rd, byCityNormal(p), cell);
  } else if (what == 1) {
    col = byTerrainShade(ro + rd * tHit);
  }
  // aerial perspective
  if (tHit < 1e8) col = mix(col, vec3(0.76, 0.88, 0.98), 1.0 - exp(-tHit * 0.011));
  // lens flare: ghosts on the line from the sun through the centre of the screen
  vec3 cs = transpose3(cam) * sunDir();
  if (cs.z > 0.0) {
    vec2 sp = cs.xy / cs.z * 1.5;
    float vis = smoothstep(1.2, 0.3, length(sp));
    for (int k = 1; k < 5; k++) {
      float fk = float(k);
      vec2 fp = sp * (1.0 - fk * 0.45);
      float r = 0.018 + 0.012 * fk;
      col += hue2rgb(0.5 + fk * 0.08) * 0.06 * vis * (1.0 + uPulse * 0.5) * smoothstep(r, r * 0.6, length(q - fp));
    }
    col += vec3(1.0, 0.95, 0.85) * 0.25 * vis * exp(-length(q - sp) * 6.0);
  }
  col *= 1.0 + uPulse * 0.06;
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.5), vec3(0.92)), 1.0);
}
`;

const ORBS = `
/* Chrome Orbs: glossy spheres orbiting over a mirror floor, two reflection bounces */
const int N = 6;
vec4 orb(int i) {
  float fi = float(i);
  float a = uTime * (0.25 + fi * 0.03) + fi * 1.047;
  float band = i < 2 ? uBass : (i < 4 ? uMid : uHigh);
  float r = 0.7 + band * 0.6 + (i == 0 ? uPulse * 0.2 : 0.0);
  return vec4(cos(a) * 3.2, 1.2 + r + sin(uTime * 0.7 + fi) * 0.5, sin(a) * 3.2, r);
}
float hitOrbs(vec3 ro, vec3 rd, out vec3 n, out int id) {
  float best = 1e9;
  id = -1;
  for (int i = 0; i < N; i++) {
    vec4 s = orb(i);
    vec3 oc = ro - s.xyz;
    float b = dot(oc, rd), c = dot(oc, oc) - s.w * s.w, h = b * b - c;
    if (h > 0.0) {
      float t = -b - sqrt(h);
      if (t > 0.001 && t < best) { best = t; n = normalize(ro + rd * t - s.xyz); id = i; }
    }
  }
  return best;
}
vec3 floorCol(vec3 p) {
  float chk = mod(floor(p.x * 0.5) + floor(p.z * 0.5), 2.0);
  vec3 c = mix(vec3(0.85, 0.95, 1.0), vec3(0.25, 0.75, 0.85), chk);
  return c * (0.6 + 0.4 * exp(-length(p.xz) * 0.05));
}
void main() {
  vec2 q = uv();
  float a = uTime * 0.12;
  vec3 ro = vec3(cos(a) * 11.0, 4.5 + sin(uTime * 0.2), sin(a) * 11.0);
  vec3 rd = lookAt(ro, vec3(0.0, 1.5, 0.0)) * normalize(vec3(q, 1.6));
  vec3 col = vec3(0.0);
  vec3 att = vec3(1.0);
  for (int bounce = 0; bounce < 3; bounce++) {
    vec3 n; int id;
    float tO = hitOrbs(ro, rd, n, id);
    float tF = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
    if (tO < tF && tO < 1e8) {
      vec3 tint = mix(vec3(1.0), hue2rgb(uHue + float(id) * 0.08), 0.35);
      float spec = pow(max(dot(reflect(rd, n), sunDir()), 0.0), 80.0);
      col += att * spec * 2.0;
      att *= tint * 0.85;
      ro = ro + rd * tO + n * 0.002;
      rd = reflect(rd, n);
    } else if (tF < 1e8) {
      vec3 p = ro + rd * tF;
      float fog = exp(-tF * 0.03);
      col += att * floorCol(p) * 0.55 * fog;
      att *= 0.45 * fog;
      ro = p + vec3(0.0, 0.002, 0.0);
      rd = reflect(rd, vec3(0.0, 1.0, 0.0));
    } else {
      col += att * clouds(ro, rd, aeroSky(rd));
      break;
    }
  }
  col *= 1.0 + uPulse * 0.06;
  gl_FragColor = vec4(col, 1.0);
}
`;

const OCEAN = `
/* Aqua Waves: an open ocean that swells with the bass, sun glints, clouds, Aero turquoise */
float sea(vec2 p) {
  float amp = 0.5 + uBass * 1.2;
  float h = 0.0;
  h += sin(p.x * 0.16 + uTime * 0.9) * 0.9;
  h += sin(dot(p, vec2(0.11, 0.17)) + uTime * 1.3) * 0.7;
  h += sin(dot(p, vec2(-0.21, 0.12)) + uTime * 1.7) * 0.4;
  h += (noise(p * 0.5 + uTime * 0.4) - 0.5) * (0.6 + uHigh);
  return h * amp;
}
void main() {
  vec2 q = uv();
  vec3 ro = vec3(0.0, 6.0 + uPulse * 0.3, uTime * 3.0);
  vec3 rd = lookAt(ro, ro + vec3(sin(uTime * 0.07) * 3.0, -1.2, 10.0)) * normalize(vec3(q, 1.4));
  vec3 col = clouds(ro, rd, aeroSky(rd));
  if (rd.y < 0.0) {
    float d = 0.0;
    for (int i = 0; i < 70; i++) {
      vec3 p = ro + rd * d;
      float h = p.y - sea(p.xz);
      if (h < 0.01 * d) break;
      d += max(0.1, h * 0.6);
      if (d > 220.0) break;
    }
    vec3 p = ro + rd * d;
    float e = 0.2;
    vec3 n = normalize(vec3(sea(p.xz - vec2(e, 0.0)) - sea(p.xz + vec2(e, 0.0)), 2.0 * e, sea(p.xz - vec2(0.0, e)) - sea(p.xz + vec2(0.0, e))));
    vec3 r = reflect(rd, n);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    vec3 water = mix(vec3(0.0, 0.25, 0.35), vec3(0.1, 0.75, 0.8), 0.3 + 0.4 * max(p.y, 0.0) / 3.0); // turquoise crests
    col = mix(water, clouds(p, r, aeroSky(r)), fres);
    col += vec3(1.0, 0.95, 0.8) * pow(max(dot(r, sunDir()), 0.0), 200.0) * 3.0; // glints
    col = mix(col, vec3(0.78, 0.92, 1.0), 1.0 - exp(-d * 0.008));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

const HILLS = `
/* Bliss Hills: soft green rolling hills under a deep Aero sky with drifting clouds and a lens flare */
float hill(vec2 p) {
  float h = sin(p.x * 0.05) * 3.0 + sin(p.y * 0.04 + 1.3) * 3.5 + fbm(p * 0.03) * 6.0;
  return h * (0.9 + 0.2 * uBass) - 2.0;
}
void main() {
  vec2 q = uv();
  vec3 ro = vec3(uTime * 2.0, 0.0, uTime * 1.5);
  ro.y = hill(ro.xz) + 3.5 + uPulse * 0.15;
  vec3 rd = lookAt(ro, ro + vec3(2.0, -0.2, 8.0)) * normalize(vec3(q, 1.5));
  vec3 col = clouds(ro, rd, aeroSky(rd));
  float d = 0.3;
  bool hit = false;
  for (int i = 0; i < 128; i++) {
    vec3 p = ro + rd * d;
    float h = p.y - hill(p.xz);
    if (h < 0.004 * d) { hit = true; break; }
    d += max(0.05, h * 0.35) + d * 0.004; // small steps up close, larger far away
    if (d > 200.0) break;
  }
  if (!hit && rd.y < 0.0) hit = true; // a downward ray that ran out of steps is over distant ground: lost in the haze
  if (hit) {
    vec3 p = ro + rd * d;
    float e = 0.2;
    vec3 n = normalize(vec3(hill(p.xz - vec2(e, 0.0)) - hill(p.xz + vec2(e, 0.0)), 2.0 * e, hill(p.xz - vec2(0.0, e)) - hill(p.xz + vec2(0.0, e))));
    float shimmer = noise(p.xz * 2.0 + uTime * (1.0 + uHigh * 3.0)) * 0.15; // grass in the wind
    vec3 grass = mix(vec3(0.15, 0.55, 0.12), vec3(0.55, 0.85, 0.2), smoothstep(-2.0, 6.0, p.y) + shimmer);
    float dif = max(dot(n, sunDir()), 0.0);
    col = grass * (0.35 + 0.9 * dif);
    col = mix(col, vec3(0.75, 0.9, 1.0), 1.0 - exp(-d * 0.01));
  }
  // lens flare toward the sun
  vec3 sd = sunDir();
  vec3 cs = transpose3(lookAt(ro, ro + vec3(2.0, -0.2, 8.0))) * sd;
  if (cs.z > 0.0) {
    vec2 sp = cs.xy / cs.z * 1.5;
    for (int k = 1; k < 4; k++) {
      vec2 fp = sp * (1.0 - float(k) * 0.55);
      col += hue2rgb(uHue + float(k) * 0.15) * 0.08 * (1.0 + uPulse) * smoothstep(0.06, 0.0, length(q - fp) - 0.02 * float(k));
    }
  }
  gl_FragColor = vec4(col, 1.0);
}
`;


const CRYSTALS = `
/* Crystal Garden: glossy crystals turning slowly above still water, catching the Aero sky */
float octa(vec3 p, float s) { p = abs(p); return (p.x + p.y + p.z - s) * 0.57735; }
mat2 rot(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
float map(vec3 p, out vec2 cell) {
  cell = floor(p.xz / 6.0);
  vec3 q = p;
  q.xz = mod(p.xz, 6.0) - 3.0;
  float k = hash(cell);
  q.y -= 2.5 + sin(uTime * 0.6 + k * 6.28) * 0.6 + uPulse * 0.3 * k;
  q.xz = rot(uTime * (0.3 + k * 0.5)) * q.xz;
  q.xy = rot(0.5 + k) * q.xy;
  float band = k < 0.33 ? uBass : (k < 0.66 ? uMid : uHigh);
  return octa(q, 0.9 + band * 0.7);
}
void main() {
  vec2 q = uv();
  vec3 ro = vec3(uTime * 1.2, 4.0, uTime * 0.8);
  vec3 rd = lookAt(ro, ro + vec3(4.0, -1.5, 6.0)) * normalize(vec3(q, 1.5));
  vec3 col = clouds(ro, rd, aeroSky(rd));
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float d = 0.0;
  vec2 cell;
  bool hit = false;
  for (int i = 0; i < 90; i++) {
    float h = map(ro + rd * d, cell);
    if (h < 0.002) { hit = true; break; }
    d += h * 0.7;
    if (d > 60.0 || d > tW) break;
  }
  if (hit && d < tW) {
    vec3 p = ro + rd * d;
    float e = 0.003;
    vec2 c2;
    vec3 n = normalize(vec3(map(p + vec3(e, 0, 0), c2) - map(p - vec3(e, 0, 0), c2), map(p + vec3(0, e, 0), c2) - map(p - vec3(0, e, 0), c2), map(p + vec3(0, 0, e), c2) - map(p - vec3(0, 0, e), c2)));
    vec3 r = reflect(rd, n);
    float fres = 0.3 + 0.7 * pow(1.0 - abs(dot(rd, n)), 3.0);
    vec3 tint = hue2rgb(uHue + hash(cell) * 0.25);
    col = mix(tint * 0.6, aeroSky(r), fres) + pow(max(dot(r, sunDir()), 0.0), 50.0) * 1.5;
    col = mix(col, vec3(0.78, 0.92, 1.0), 1.0 - exp(-d * 0.02));
  } else if (tW < 1e8) {
    vec3 p = ro + rd * tW;
    vec3 r = reflect(rd, vec3(0.0, 1.0, 0.0));
    float fres = 0.15 + 0.85 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    col = mix(vec3(0.0, 0.2, 0.3), aeroSky(r), fres);
    col = mix(col, vec3(0.78, 0.92, 1.0), 1.0 - exp(-tW * 0.015));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export const BRYCE_VALLEY: Scene = { id: 'bryce', name: 'Bryce Valley', glsl: BRYCE };
export const CHROME_ORBS: Scene = { id: 'orbs', name: 'Chrome Orbs', glsl: ORBS };
export const AQUA_WAVES: Scene = { id: 'ocean', name: 'Aqua Waves', glsl: OCEAN };
export const BLISS_HILLS: Scene = { id: 'hills', name: 'Bliss Hills', glsl: HILLS };
export const CRYSTAL_GARDEN: Scene = { id: 'crystals', name: 'Crystal Garden', glsl: CRYSTALS };
