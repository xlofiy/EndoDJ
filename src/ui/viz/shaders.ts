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
/* the first 3 octaves of fbm (the same field minus octaves 4-5, worth < 0.094): for march loops and bounds */
float fbm3(vec2 p) { return 0.5 * noise(p) + 0.25 * noise(p * 2.03 + vec2(1.7, 9.2)) + 0.125 * noise(p * 4.1209 + vec2(5.151, 27.876)); }
vec3 sunDir() { return normalize(vec3(-0.4, 0.35 + 0.05 * sin(uTime * 0.05), 0.8)); }
/* Frutiger Aero sky: deep blue zenith, cyan middle, pale horizon, warm sun (steady: a sun that pulses with the beat looks wrong) */
vec3 aeroSky(vec3 rd, float disc) { // disc: sun disc gain (5 = white-hot; scenes with the sun in frame and their own flare use less)
  float y = max(rd.y, 0.0);
  vec3 col = mix(vec3(0.78, 0.93, 1.0), vec3(0.06, 0.38, 0.86), pow(y, 0.55));
  float s = max(dot(rd, sunDir()), 0.0);
  col += vec3(1.0, 0.92, 0.75) * (pow(s, 600.0) * disc + pow(s, 14.0) * 0.35);
  return col;
}
vec3 aeroSky(vec3 rd) { return aeroSky(rd, 5.0); }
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
  if (p.x >= 17.0) return -2.5; // the lake on the right, where the city stands: no noise to pay for
  float h = fbm(p * 0.045) * 16.0 * (0.85 + 0.3 * uBass) - 3.0 + noise(p * 0.4) * 0.6;
  return mix(h, -2.5, smoothstep(6.0, 17.0, p.x));
}
/* an upper bound of byTerrain from 3 octaves (octaves 4-5 add < 0.094 * 16 * 1.15, the fine noise < 0.6) */
float byTerrainHi(vec2 p) {
  if (p.x >= 17.0) return -2.5;
  float h = (fbm3(p * 0.045) + 0.094) * 16.0 * (0.85 + 0.3 * uBass) - 2.4;
  return mix(h, -2.5, smoothstep(6.0, 17.0, p.x));
}
/* skyline: towers in a grid across the lake, x 40-80, repeating along z */
const float BY_CELL = 8.0;
vec4 byTower(vec2 cell) {
  float h = hash(cell + 3.1);
  if (h < 0.3 || cell.x < 0.0 || cell.x > 4.0) return vec4(0.0);
  float height = (8.0 + pow(hash(cell + 7.7), 1.4) * 34.0 + cell.x * 3.0) * (1.0 + uBass * 0.12);
  return vec4(1.5 + hash(cell + 1.3) * 1.2, height, 1.5 + hash(cell + 5.9) * 1.2, h);
}
/* ray vs box (centre c, half size h): entry t, or 1e9; n gets the entry face normal */
float byBox(vec3 ro, vec3 inv, vec3 c, vec3 h, inout vec3 n) {
  vec3 t1 = (c - h - ro) * inv, t2 = (c + h - ro) * inv;
  vec3 tn = min(t1, t2), tf = max(t1, t2);
  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
  if (a > b || a < 0.0) return 1e9;
  n = -sign(inv) * step(tn.yzx, tn) * step(tn.zxy, tn);
  return a;
}
/* the skyline by cell walking: one analytic box (and crown) test per cell crossed, no sphere tracing */
float byCityTrace(vec3 ro, vec3 rd, float tmax, int maxIt, out vec3 n, out vec2 cell) {
  n = vec3(0.0, 1.0, 0.0);
  cell = vec2(0.0);
  float t = 0.0;
  if (ro.x < 40.0) { if (rd.x <= 0.0) return 1e9; t = (40.0 - ro.x) / rd.x; }
  else if (ro.x > 80.0) { if (rd.x >= 0.0) return 1e9; t = (80.0 - ro.x) / rd.x; }
  vec3 inv = 1.0 / (rd + vec3(1e-6));
  for (int i = 0; i < 24; i++) {
    if (t > tmax || i >= maxIt) break;
    vec3 p = ro + rd * (t + 0.01);
    if (p.x < 39.9 || p.x > 80.1 || (rd.y > 0.0 && p.y > 64.0)) break;
    vec2 q = vec2(p.x - 40.0, p.z);
    vec2 cl = floor(q / BY_CELL);
    vec4 tw = byTower(cl);
    if (tw.y > 0.0) {
      vec3 cc = vec3(40.0 + (cl.x + 0.5) * BY_CELL, tw.y * 0.5 - 2.5, (cl.y + 0.5) * BY_CELL);
      float th = byBox(ro, inv, cc, tw.xyz * vec3(1.0, 0.5, 1.0), n);
      // a setback crown on the taller towers: the 90s stepped-skyscraper silhouette
      vec3 n2;
      float tc = tw.y > 22.0 ? byBox(ro, inv, vec3(cc.x, tw.y + 1.5, cc.z), vec3(tw.x * 0.6, 2.0, tw.z * 0.6), n2) : 1e9;
      if (tc < th) { th = tc; n = n2; }
      if (th < tmax) { cell = cl; return th; }
    }
    vec2 ex = (step(0.0, rd.xz) * BY_CELL - (q - cl * BY_CELL)) * inv.xz; // on to the next cell
    t += min(ex.x, ex.y) + 0.01;
  }
  return 1e9;
}
/* Bryce sky: deep gradient, warm horizon, big sun halo, lit puffy cumulus */
vec3 bySky(vec3 ro, vec3 rd, bool lo) {
  vec3 col = aeroSky(rd);
  float s = max(dot(rd, sunDir()), 0.0);
  col += vec3(1.0, 0.75, 0.45) * pow(1.0 - max(rd.y, 0.0), 6.0) * 0.18; // warm horizon glow
  col += vec3(1.0, 0.9, 0.7) * pow(s, 4.0) * 0.18;                       // wide halo
  if (rd.y > 0.01) {
    vec2 p = ro.xz + rd.xz * ((70.0 - ro.y) / rd.y);
    vec2 w = p * 0.010 + vec2(uTime * 0.012, 0.0);
    float c = smoothstep(0.42, 0.78, lo ? fbm3(w) + 0.047 : fbm(w)); // lo: in rippled water, fine octaves unreadable
    if (c > 0.0) {
      // shaded undersides: sample toward the sun (3 octaves + the mean of the other two); lo: plain lit cloud
      float lit = lo ? c : smoothstep(0.42, 0.78, fbm3(w + sunDir().xz * 0.03) + 0.047);
      vec3 cloud = mix(vec3(0.62, 0.70, 0.82), vec3(1.0, 0.98, 0.95), clamp(1.0 - (lit - c) * 3.0, 0.0, 1.0));
      col = mix(col, cloud + vec3(1.0, 0.85, 0.6) * pow(s, 8.0) * 0.4, c * smoothstep(0.0, 0.3, rd.y) * 0.9);
    }
  }
  return col;
}
/* the sky without clouds, for small or rippled reflections where cloud detail cannot be read */
vec3 bySkyCheap(vec3 rd) {
  vec3 col = aeroSky(rd);
  col += vec3(1.0, 0.75, 0.45) * pow(1.0 - max(rd.y, 0.0), 6.0) * 0.18;
  col += vec3(1.0, 0.9, 0.7) * pow(max(dot(rd, sunDir()), 0.0), 4.0) * 0.18;
  return mix(col, vec3(0.9, 0.93, 0.97), smoothstep(0.05, 0.5, rd.y) * 0.3); // the average cloud cover
}
vec3 byGlass(vec3 p, vec3 rd, vec3 n, vec2 cell) {
  // glossy aqua glass with a white window grid; reflects the sky; a few windows catch the light
  float tint = hash(cell + 9.2);
  vec3 base = mix(vec3(0.10, 0.45, 0.62), vec3(0.20, 0.62, 0.58), tint);
  vec2 g = abs(n.x) > 0.5 ? vec2(p.z, p.y) : vec2(p.x, p.y);
  float mull = max(step(0.86, fract(g.x * 0.8)), step(0.8, fract(g.y * 0.6)));
  vec3 r = reflect(rd, n);
  float fres = 0.25 + 0.75 * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
  vec3 col = mix(base, bySkyCheap(r), fres * 0.8);
  col = mix(col, vec3(0.92, 0.97, 1.0), mull * 0.55);
  col += vec3(1.0, 0.95, 0.8) * pow(max(dot(r, sunDir()), 0.0), 40.0) * 0.9;
  float glint = step(0.93, hash(floor(g * vec2(0.8, 0.6)) + cell * 3.7)) * (1.0 - mull);
  col += vec3(0.7, 0.95, 1.0) * glint * 0.12;
  col *= 0.72 + 0.4 * max(dot(n, sunDir()), 0.0); // sun side vs shade side
  col += vec3(0.5, 0.9, 1.0) * pow(1.0 - max(dot(-rd, n), 0.0), 5.0) * 0.1; // aqua rim
  if (n.y > 0.5) col = vec3(0.88, 0.94, 0.98); // roof caps
  return col;
}
vec3 byTerrainShade(vec3 pos) {
  // forward differences: 3 terrain samples instead of 4
  float e = 0.15, h0 = byTerrain(pos.xz);
  vec3 n = normalize(vec3(h0 - byTerrain(pos.xz + vec2(e, 0.0)), e, h0 - byTerrain(pos.xz + vec2(0.0, e))));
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
  // a slow swell half a beat wide, from the beat phase (continuous, also in Calm mode)
  float sw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  // fly up the lake between the mountains (left) and the skyline (right, from x 38): clear of both
  vec3 ro = vec3(24.0 + sin(t * 0.13) * 4.0, 11.0 + sin(t * 0.21) * 1.5, t * 6.0);
  vec3 fwd = normalize(vec3(sin(t * 0.13 + 0.6) * 3.0 + 1.0, -2.2, 12.0));
  ro.y = max(ro.y, max(byTerrain(ro.xz), byTerrain(ro.xz + fwd.xz * 12.0)) + 5.0); // look ahead: never into a hill
  vec3 ta = ro + fwd * 12.0;
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, 1.5));
  vec3 col;
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec3 cn;
  vec2 cell;
  float tHit = byCityTrace(ro, rd, min(tW, 200.0), 24, cn, cell);
  int what = tHit < 1e8 ? 2 : 0; // 1 terrain, 2 tower
  // the mountains: only where the ray crosses x < 17, and only until the lake or a tower
  float d = max(0.5, ro.x > 17.0 ? (17.0 - ro.x) / min(rd.x, -1e-4) : 0.0);
  float dEnd = min(min(tW, tHit), 200.0);
  if (rd.x < 0.0 || ro.x < 17.0) for (int i = 0; i < 44; i++) {
    if (d > dEnd || (rd.y > 0.0 && ro.y + rd.y * d > 15.5)) break;
    vec3 p = ro + rd * d;
    float ht = p.y - byTerrainHi(p.xz);
    if (ht < 0.6 + 0.02 * d) ht = p.y - byTerrain(p.xz); // the full fbm only near the ground (and always for the hit test)
    if (ht < 0.02 * d) { tHit = d; what = 1; break; }
    d += max(0.12 + d * 0.006, ht * 0.58);
  }
  // the chrome sphere, hovering ahead and swelling softly with the beat
  vec3 sc = ro + fwd * 24.0 + vec3(-5.0, 2.5 + sin(uTime * 0.8) * 0.6, 0.0); // left of centre, in view, over the water
  float sr = 2.4 + sw * 0.08 + uBass * 0.4;
  vec3 oc = ro - sc;
  float b = dot(oc, rd), cc = dot(oc, oc) - sr * sr, disc = b * b - cc;
  float tS = disc > 0.0 ? -b - sqrt(disc) : 1e9;
  if (tS > 0.0 && tS < tHit && tS < tW) {
    vec3 p = ro + rd * tS;
    vec3 n = normalize(p - sc);
    vec3 r = reflect(rd, n);
    col = mix(bySky(p, r, false), vec3(0.25, 0.45, 0.4), smoothstep(0.0, -0.3, r.y)) * 0.95;
    col += pow(max(dot(r, sunDir()), 0.0), 60.0) * 1.5;
    tHit = tS;
  } else if (tW < tHit) {
    // the lake: ripples, fresnel, and the skyline mirrored in it
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * 0.6 + uTime * 0.3;
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.08 * (1.0 + uHigh), 1.0, (noise(w + 7.3) - 0.5) * 0.08 * (1.0 + uHigh)));
    vec3 r = reflect(rd, n);
    vec3 rn;
    vec2 rc;
    float tr = byCityTrace(p, r, 160.0, 14, rn, rc);
    vec3 refl = tr < 1e8 ? byGlass(p + r * tr, r, rn, rc) * 0.85 : bySky(p, r, true);
    float fres = 0.25 + 0.75 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    col = mix(vec3(0.02, 0.2, 0.28), refl, fres);
    tHit = tW;
  } else if (what == 2) {
    col = byGlass(ro + rd * tHit, rd, cn, cell);
  } else if (what == 1) {
    col = byTerrainShade(ro + rd * tHit);
  } else {
    col = bySky(ro, rd, false);
  }
  // aerial perspective
  if (tHit < 1e8) col = mix(col, vec3(0.76, 0.88, 0.98), 1.0 - exp(-tHit * 0.011));
  // lens flare: ghosts on the line from the sun through the centre of the screen (steady: it is the sun)
  vec3 cs = transpose3(cam) * sunDir();
  if (cs.z > 0.0) {
    vec2 sp = cs.xy / cs.z * 1.5;
    float vis = smoothstep(1.2, 0.3, length(sp));
    for (int k = 1; k < 5; k++) {
      float fk = float(k);
      vec2 fp = sp * (1.0 - fk * 0.45);
      float r = 0.018 + 0.012 * fk;
      col += hue2rgb(0.5 + fk * 0.08) * 0.07 * vis * smoothstep(r, r * 0.6, length(q - fp));
    }
    col += vec3(1.0, 0.95, 0.85) * 0.25 * vis * exp(-length(q - sp) * 6.0);
  }
  col *= 1.0 + sw * 0.025;
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft highlight shoulder: no blown-out white
  gl_FragColor = vec4(pow(col, vec3(0.92)), 1.0);
}
`;

const ORBS = `
/* Chrome Orbs: glossy spheres orbiting over a mirror floor, two reflection bounces */
const int N = 6;
float orbSw; // a slow swell, half a beat wide, from the beat phase (continuous, also in Calm mode)
vec4 orb(int i) {
  float fi = float(i);
  // one shared speed, 60 deg apart, ring never tighter than two orbs: they never pass through each other
  float a = uTime * 0.25 + fi * 1.047;
  float ring = 3.4 + 0.4 * sin(uTime * 0.3);
  float band = i < 2 ? uBass : (i < 4 ? uMid : uHigh);
  float r = 0.7 + band * 0.6 + (i == 0 ? orbSw * 0.08 : 0.0);
  return vec4(cos(a) * ring, 1.2 + r + sin(uTime * 0.7 + fi) * 0.5, sin(a) * ring, r);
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
  orbSw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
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
      col += att * mix(aeroSky(normalize(vec3(rd.x, 0.02, rd.z))), floorCol(p) * 0.55, fog); // far floor fades into the horizon sky
      att *= 0.45 * fog;
      ro = p + vec3(0.0, 0.002, 0.0);
      rd = reflect(rd, vec3(0.0, 1.0, 0.0));
    } else {
      col += att * clouds(ro, rd, aeroSky(rd));
      break;
    }
  }
  col *= 1.0 + orbSw * 0.025;
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft highlight shoulder: no blown-out white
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
  vec3 ro = vec3(0.0, 5.4, uTime * 3.0);
  vec3 rd = lookAt(ro, ro + vec3(sin(uTime * 0.07) * 3.0 - 2.0, -0.9, 10.0)) * normalize(vec3(q, 1.25)); // low and wide, turned a little towards the sun
  vec3 col;
  if (rd.y >= 0.0) col = clouds(ro, rd, aeroSky(rd));
  else {
    // start where the ray drops below the highest possible crest
    float d = max(0.0, (ro.y - 4.8 * (0.5 + 1.2 * uBass) / 1.7) / -rd.y);
    for (int i = 0; i < 40; i++) {
      vec3 p = ro + rd * d;
      float h = p.y - sea(p.xz);
      if (h < 0.01 * d) break;
      d += max(0.1, h * 0.6) + d * 0.004;
      if (d > 220.0) break;
    }
    vec3 p = ro + rd * d;
    float e = 0.2;
    vec3 n = normalize(vec3(sea(p.xz - vec2(e, 0.0)) - sea(p.xz + vec2(e, 0.0)), 2.0 * e, sea(p.xz - vec2(0.0, e)) - sea(p.xz + vec2(0.0, e))));
    vec3 r = reflect(rd, n);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    float crest = clamp(p.y / (2.4 * (0.5 + 1.2 * uBass)), 0.0, 1.0);
    vec3 water = mix(vec3(0.0, 0.2, 0.32), vec3(0.05, 0.6, 0.68), 0.25 + 0.5 * crest); // turquoise crests
    // light through the thin crests: glassy aqua where a wave stands between the eye and the sun
    vec3 L = sunDir();
    water += vec3(0.1, 0.85, 0.7) * pow(max(dot(rd, L), 0.0), 3.0) * crest * crest * 0.6 * max(dot(n, -L) + 0.6, 0.0);
    col = mix(water, clouds(p, r, aeroSky(r, 0.0)), fres); // the glints below are the sun's reflection: a 5x disc on top blew out
    // foam on the highest crests, streaked by the wind
    float foam = smoothstep(0.72, 0.95, crest + 0.3 * (noise(p.xz * vec2(0.9, 2.2) + uTime * 0.3) - 0.5));
    col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.7 * exp(-d * 0.02));
    col += vec3(1.0, 0.95, 0.8) * (pow(max(dot(r, L), 0.0), 200.0) * 1.4 + pow(max(dot(r, L), 0.0), 24.0) * 0.15); // glints and the glitter path
    col = mix(col, vec3(0.78, 0.92, 1.0), 1.0 - exp(-d * 0.008));
  }
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft highlight shoulder: no blown-out white
  gl_FragColor = vec4(col, 1.0);
}
`;

const CRYSTALS = `
/* Crystal Garden: glossy crystals turning slowly above still water, catching the Aero sky */
float octa(vec3 p, float s) { p = abs(p); return (p.x + p.y + p.z - s) * 0.57735; }
mat2 rot(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
float crSw; // a slow swell, half a beat wide, from the beat phase (continuous, also in Calm mode)
float map(vec3 p, out vec2 cell) {
  cell = floor(p.xz / 6.0);
  vec3 q = p;
  q.xz = mod(p.xz, 6.0) - 3.0;
  float k = hash(cell);
  if (k < 0.35) { vec2 e = 3.0 - abs(q.xz); return min(e.x, e.y) + 1.2; } // an empty cell: open water (no crystal reaches 1.2 into it)
  q.y -= 2.5 + sin(uTime * 0.6 + k * 6.28) * 0.6 + crSw * 0.15 * k;
  float band = k < 0.33 ? uBass : (k < 0.66 ? uMid : uHigh);
  float s = 0.9 + band * 0.7;
  q.xz = rot(uTime * (0.3 + k * 0.5)) * q.xz;
  q.xy = rot(0.5 + k) * q.xy;
  return octa(q, s);
}
void main() {
  vec2 q = uv();
  crSw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  // glide above the crystals (their tops reach y ~4.7), never through them
  vec3 ro = vec3(uTime * 1.2, 6.3 + sin(uTime * 0.2) * 0.4, uTime * 0.8);
  vec3 rd = lookAt(ro, ro + vec3(4.0, -1.5, 6.0)) * normalize(vec3(q, 1.25)); // a long view to the horizon over the crystal field
  vec3 col = vec3(0.0);
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  // the crystals fill the slab y 0.2-5: march only inside it (none above the camera)
  float d = rd.y < 0.0 ? (ro.y - 5.0) / -rd.y : 1e9;
  vec2 cell;
  bool hit = false;
  for (int i = 0; i < 48; i++) {
    if (d > 70.0 || d > tW) break;
    float h = map(ro + rd * d, cell);
    if (h < 0.002 * (1.0 + d * 0.1)) { hit = true; break; }
    d += h * 0.75;
  }
  if (hit && d < tW) {
    vec3 p = ro + rd * d;
    vec2 c2, e = vec2(0.003, -0.003); // tetrahedral normal: 4 samples, not 6
    vec3 n = normalize(e.xyy * map(p + e.xyy, c2) + e.yyx * map(p + e.yyx, c2) + e.yxy * map(p + e.yxy, c2) + e.xxx * map(p + e.xxx, c2));
    vec3 r = reflect(rd, n);
    float fres = 0.3 + 0.7 * pow(1.0 - abs(dot(rd, n)), 3.0);
    vec3 tint = hue2rgb(uHue + hash(cell) * 0.25);
    vec3 thru = aeroSky(refract(rd, n, 0.67)) * tint; // the sky bent through the crystal, tinted
    col = mix(mix(tint * 0.5, thru, 0.45), aeroSky(r), fres) + pow(max(dot(r, sunDir()), 0.0), 50.0) * 1.5;
    col += tint * pow(1.0 - abs(dot(rd, n)), 4.0) * 0.3; // glowing facet edges
    col += tint * smoothstep(0.2, -0.6, n.y) * 0.35; // light gathered in the lower facets, as in cut glass
    col *= 0.85 + 0.25 * max(dot(n, sunDir()), 0.0);
    col = mix(col, vec3(0.78, 0.92, 1.0), 1.0 - exp(-d * 0.02));
  } else if (tW < 1e8) {
    vec3 pw = ro + rd * tW;
    vec2 wv = pw.xz * 0.5 + vec2(uTime * 0.2, uTime * 0.13);
    vec3 wn = normalize(vec3((noise(wv) - 0.5) * 0.06, 1.0, (noise(wv + 4.3) - 0.5) * 0.06));
    vec3 r = reflect(rd, wn);
    float fres = 0.15 + 0.85 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    vec3 env = clouds(pw, r, aeroSky(r));
    // the crystals mirrored: a short march of the reflected ray through the slab (coarse, but it is rippled anyway)
    float dr = 0.3;
    vec2 rc;
    for (int i = 0; i < 14; i++) {
      vec3 pr = pw + r * dr;
      if (pr.y > 5.0) break;
      float h = map(pr, rc);
      if (h < 0.08) { env = mix(hue2rgb(uHue + hash(rc) * 0.25) * 0.9, env, 0.4); break; }
      dr += h;
    }
    col = mix(vec3(0.0, 0.2, 0.3), env, fres) + vec3(1.0, 0.95, 0.85) * pow(max(dot(r, sunDir()), 0.0), 300.0) * 2.0;
    // each crystal throws a soft pool of its colour on the water below it
    vec2 cl = floor(pw.xz / 6.0);
    float pool = exp(-dot(mod(pw.xz, 6.0) - 3.0, mod(pw.xz, 6.0) - 3.0) * 0.5);
    col += hue2rgb(uHue + hash(cl) * 0.25) * pool * 0.3;
    col = mix(col, vec3(0.78, 0.92, 1.0), 1.0 - exp(-tW * 0.012));
  } else col = clouds(ro, rd, aeroSky(rd));
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft highlight shoulder: no blown-out white
  gl_FragColor = vec4(col, 1.0);
}
`;

export const BRYCE_VALLEY: Scene = { id: 'bryce', name: 'Bryce Valley', glsl: BRYCE };
export const CHROME_ORBS: Scene = { id: 'orbs', name: 'Chrome Orbs', glsl: ORBS };
export const AQUA_WAVES: Scene = { id: 'ocean', name: 'Aqua Waves', glsl: OCEAN };
export const CRYSTAL_GARDEN: Scene = { id: 'crystals', name: 'Crystal Garden', glsl: CRYSTALS };
