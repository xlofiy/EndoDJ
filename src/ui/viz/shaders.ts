/**
 * 3D visuals: raymarched scenes in WebGL 1 fragment shaders (GLSL ES 1.0), original code inspired
 * by the look of classic 90s landscape renderers (fractal terrain, chrome spheres, water, haze)
 * and Frutiger Aero (glossy, sky-blue, green, light). Every scene "breathes" with the music:
 * uBass / uMid / uHigh are 0…1 band levels, uPulse is 1 on the beat and decays to the next.
 */

export type Mode3D = 'bryce' | 'orbs' | 'ocean' | 'hills' | 'glasstunnel' | 'crystals';

export const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** shared uniforms and helpers: noise, fbm, the Aero sky, a look-at camera */
const COMMON = `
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
vec2 uv() { return (gl_FragCoord.xy - 0.5 * uRes) / uRes.y; }
`;

const BRYCE = `
/* Bryce Valley: fractal mountains with snow, a mirror lake, a floating chrome sphere, aerial haze */
float terrain(vec2 p) {
  float h = fbm(p * 0.045) * 16.0 * (0.85 + 0.3 * uBass) - 3.0;
  return h + noise(p * 0.4) * 0.6;
}
vec3 terrainNormal(vec2 p) {
  float e = 0.15;
  return normalize(vec3(terrain(p - vec2(e, 0.0)) - terrain(p + vec2(e, 0.0)), 2.0 * e, terrain(p - vec2(0.0, e)) - terrain(p + vec2(0.0, e))));
}
vec3 shadeTerrain(vec3 pos, vec3 rd) {
  vec3 n = terrainNormal(pos.xz);
  float slope = n.y;
  vec3 col = mix(vec3(0.45, 0.42, 0.40), vec3(0.20, 0.55, 0.30), smoothstep(0.65, 0.9, slope)); // rock → grass
  col = mix(vec3(0.85, 0.80, 0.62), col, smoothstep(0.2, 1.2, pos.y)); // sand at the shore
  col = mix(col, vec3(0.97), smoothstep(7.0, 9.5, pos.y + noise(pos.xz) * 1.5) * smoothstep(0.55, 0.8, slope)); // snow
  float dif = max(dot(n, sunDir()), 0.0);
  return col * (0.25 + 0.95 * dif) + vec3(0.05, 0.08, 0.12);
}
void main() {
  vec2 q = uv();
  float t = uTime * 0.6;
  vec3 ro = vec3(sin(t * 0.13) * 18.0, 9.0 + sin(t * 0.21) * 1.5 + uPulse * 0.25, t * 6.0);
  ro.y = max(ro.y, terrain(ro.xz) + 3.0);
  vec3 ta = ro + vec3(sin(t * 0.13 + 0.6) * 6.0, -2.2, 12.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.5));
  vec3 sky = clouds(ro, rd, aeroSky(rd));
  vec3 col = sky;
  float tHit = 1e9;
  // heightfield march
  float d = 0.5;
  for (int i = 0; i < 96; i++) {
    vec3 p = ro + rd * d;
    float h = p.y - terrain(p.xz);
    if (h < 0.02 * d) { tHit = d; break; }
    d += max(0.15, h * 0.45);
    if (d > 160.0) break;
  }
  // the lake
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  // the chrome sphere, hovering ahead and breathing with the beat
  vec3 sc = ro + vec3(sin(t * 0.13 + 0.6) * 6.0, -1.5 + sin(uTime * 0.8) * 0.6, 22.0);
  float sr = 2.4 + uPulse * 0.25 + uBass * 0.4;
  vec3 oc = ro - sc;
  float b = dot(oc, rd), c = dot(oc, oc) - sr * sr, disc = b * b - c;
  float tS = disc > 0.0 ? -b - sqrt(disc) : 1e9;
  if (tS > 0.0 && tS < tHit && tS < tW) {
    vec3 p = ro + rd * tS;
    vec3 n = normalize(p - sc);
    vec3 r = reflect(rd, n);
    col = mix(aeroSky(r), vec3(0.25, 0.45, 0.35), smoothstep(0.0, -0.3, r.y)) * 0.95;
    col += pow(max(dot(r, sunDir()), 0.0), 60.0) * 1.5;
  } else if (tW < tHit) {
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * 0.6 + uTime * 0.3;
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.12 * (1.0 + uHigh), 1.0, (noise(w + 7.3) - 0.5) * 0.12 * (1.0 + uHigh)));
    vec3 r = reflect(rd, n);
    float fres = 0.2 + 0.8 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    col = mix(vec3(0.02, 0.18, 0.25), clouds(p, r, aeroSky(r)), fres);
    tHit = tW;
  } else if (tHit < 1e8) {
    col = shadeTerrain(ro + rd * tHit, rd);
  }
  // aerial perspective: distant things fade into the pale sky
  if (tHit < 1e8) col = mix(col, vec3(0.75, 0.88, 0.98), 1.0 - exp(-tHit * 0.012));
  col *= 1.0 + uPulse * 0.08;
  gl_FragColor = vec4(pow(col, vec3(0.9)), 1.0);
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

const TUNNEL = `
/* Glass Tunnel: flying through glossy glass rings; speed follows the bass, rings flash on the beat */
float ring(vec3 p, float r, float th) { vec2 q = vec2(length(p.xy) - r, p.z); return length(q) - th; }
float map(vec3 p, out float idx) {
  float spacing = 2.2;
  idx = floor(p.z / spacing);
  vec3 q = vec3(p.xy, mod(p.z, spacing) - spacing * 0.5);
  float a = idx * 0.4 + uTime * 0.3;
  q.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * q.xy;
  return ring(q, 2.2 + 0.3 * sin(idx * 0.7 + uTime), 0.12 + uBass * 0.08);
}
void main() {
  vec2 q = uv();
  float z = uTime * (3.0 + uBass * 4.0) + uBeat * 0.6;
  vec3 ro = vec3(sin(uTime * 0.3) * 0.4, cos(uTime * 0.27) * 0.4, z);
  vec3 rd = normalize(vec3(q, 1.2));
  float d = 0.0, glow = 0.0, idx = 0.0;
  bool hit = false;
  for (int i = 0; i < 80; i++) {
    float h = map(ro + rd * d, idx);
    glow += 0.02 / (0.05 + abs(h));
    if (h < 0.002) { hit = true; break; }
    d += h * 0.8;
    if (d > 40.0) break;
  }
  vec3 tint = hue2rgb(uHue + idx * 0.03);
  vec3 col = mix(vec3(0.02, 0.06, 0.15), vec3(0.1, 0.35, 0.6), q.y + 0.5) * 0.5;
  if (hit) {
    vec3 p = ro + rd * d;
    float e = 0.003, tmp;
    vec3 n = normalize(vec3(map(p + vec3(e, 0, 0), tmp) - map(p - vec3(e, 0, 0), tmp), map(p + vec3(0, e, 0), tmp) - map(p - vec3(0, e, 0), tmp), map(p + vec3(0, 0, e), tmp) - map(p - vec3(0, 0, e), tmp)));
    float fres = pow(1.0 - abs(dot(rd, n)), 3.0);
    col = tint * 0.35 + aeroSky(reflect(rd, n)) * (0.3 + fres) + pow(max(dot(reflect(rd, n), normalize(vec3(0.3, 0.6, 1.0))), 0.0), 40.0);
    col *= exp(-d * 0.06);
  }
  col += tint * glow * 0.02 * (0.5 + uPulse);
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

/* GLSL ES 1.0 has no transpose(): needed for the lens flare's screen position */
const EXTRA = `
mat3 transpose3(mat3 m) { return mat3(m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]); }
`;

export const FRAGMENT: Record<Mode3D, string> = {
  bryce: COMMON + BRYCE,
  orbs: COMMON + ORBS,
  ocean: COMMON + OCEAN,
  hills: COMMON + EXTRA + HILLS,
  glasstunnel: COMMON + TUNNEL,
  crystals: COMMON + CRYSTALS,
};
