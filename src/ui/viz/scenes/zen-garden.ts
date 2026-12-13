import type { Scene } from '../scene';
/** Zen Tech Garden: white stone, a mirror pool and a tall glass monolith under a mint sky; ripples spread on each beat */
export const ZEN_GARDEN: Scene = { id: 'zen', name: 'Zen Tech Garden', glsl: `
const vec3 ZG_MONO_C = vec3(0.0, 3.4, 11.0);
const vec3 ZG_MONO_B = vec3(0.62, 3.4, 0.2);
const vec4 ZG_POOL = vec4(-4.0, 1.5, 4.0, 9.8); // x0, z0, x1, z1
const float ZG_WATER = -0.12;
vec3 zgSun() { return normalize(vec3(-0.55, 0.55, 0.62)); }
/* slab test: entry distance (or 1e9) and the face normal */
float zgBox(vec3 ro, vec3 rd, vec3 c, vec3 b, out vec3 n) {
  vec3 m = 1.0 / rd, o = (ro - c) * m, k = abs(m) * b;
  vec3 t1 = -o - k, t2 = -o + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
  if (tn > tf || tf < 0.0 || tn < 0.0) return 1e9;
  n = -sign(rd) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz);
  return tn;
}
float zgSphere(vec3 ro, vec3 rd, vec4 s) {
  vec3 oc = ro - s.xyz;
  float b = dot(oc, rd), c = dot(oc, oc) - s.w * s.w, h = b * b - c;
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : 1e9;
}
vec4 zgStone(int i) {
  if (i == 0) return vec4(-6.2, 0.55, 7.0, 0.75);
  if (i == 1) return vec4(6.0, 0.4, 4.5, 0.55);
  return vec4(7.0, 0.3, 7.6, 0.38);
}
vec3 zgSky(vec3 rd) {
  float y = rd.y;
  vec3 col = mix(vec3(0.96, 0.96, 0.95), vec3(0.81, 0.91, 0.88), smoothstep(0.0, 0.25, y));
  col = mix(col, vec3(0.5, 0.72, 0.66), smoothstep(0.25, 0.9, y));
  float s = max(dot(rd, zgSun()), 0.0);
  col += vec3(1.0, 0.98, 0.92) * (pow(s, 300.0) * 2.0 + pow(s, 8.0) * 0.25); // steady: the sun never pulses
  return col;
}
bool zgInPool(vec2 p) { return p.x > ZG_POOL.x && p.x < ZG_POOL.z && p.y > ZG_POOL.y && p.y < ZG_POOL.w; }
/* white stone: big tiles, a raked gravel bed round the stones */
vec3 zgFloor(vec3 p) {
  vec2 g = p.xz / 1.6;
  vec2 f = abs(fract(g) - 0.5);
  float grout = mix(1.0, smoothstep(0.49, 0.47, max(f.x, f.y)), exp(-length(p.xz) * 0.04)); // fades out before it can alias
  vec3 col = vec3(0.93, 0.93, 0.91) * (0.94 + 0.06 * hash(floor(g))) * (0.97 + 0.03 * noise(p.xz * 4.0));
  col *= 0.88 + 0.12 * grout;
  if (abs(p.x) > 4.8 && abs(p.x) < 9.0 && p.z > 0.5 && p.z < 12.0) { // raked gravel with rings round the stones
    float r = 1e9;
    for (int i = 0; i < 3; i++) { vec4 s = zgStone(i); r = min(r, length(p.xz - s.xz) - s.w); }
    float rake = r < 2.2 ? r : p.z; // rings near a stone, straight rows elsewhere
    col = vec3(0.9, 0.91, 0.88) * (0.9 + 0.1 * smoothstep(-0.5, 0.5, sin(rake * 14.0))) * (0.96 + 0.04 * hash(p.xz * 40.0));
  }
  // the pool's polished coping
  float edge = max(max(ZG_POOL.x - p.x, p.x - ZG_POOL.z), max(ZG_POOL.y - p.z, p.z - ZG_POOL.w));
  col = mix(col, vec3(0.97), smoothstep(0.45, 0.35, edge) * step(0.0, edge));
  return col;
}
/* nearest solid hit; kind: 1 monolith, 2 stone, 3 floor, 4 water */
float zgHit(vec3 ro, vec3 rd, out vec3 n, out float kind) {
  kind = 0.0;
  float t = 1e9;
  vec3 bn;
  float tb = zgBox(ro, rd, ZG_MONO_C, ZG_MONO_B, bn);
  if (tb < t) { t = tb; n = bn; kind = 1.0; }
  for (int i = 0; i < 3; i++) {
    vec4 s = zgStone(i);
    float ts = zgSphere(ro, rd, s);
    if (ts < t) { t = ts; n = normalize(ro + rd * ts - s.xyz); kind = 2.0; }
  }
  if (rd.y < 0.0) {
    float tf = -ro.y / rd.y;
    vec3 p = ro + rd * tf;
    if (zgInPool(p.xz)) {
      float tw = (ZG_WATER - ro.y) / rd.y;
      if (tw < t) { t = tw; n = vec3(0.0, 1.0, 0.0); kind = 4.0; }
    } else if (tf < t) { t = tf; n = vec3(0.0, 1.0, 0.0); kind = 3.0; }
  }
  return t;
}
float zgShadow(vec3 p) {
  vec3 n;
  vec3 L = zgSun();
  float s = zgBox(p, L, ZG_MONO_C, ZG_MONO_B, n) < 1e8 ? 0.0 : 1.0;
  for (int i = 0; i < 3; i++) if (zgSphere(p, L, zgStone(i)) < 1e8) s = 0.0;
  return s;
}
vec3 zgMono(vec3 p, vec3 rd, vec3 n) {
  vec3 r = reflect(rd, n);
  float fres = 0.12 + 0.88 * pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
  vec3 lp = p - ZG_MONO_C;
  vec3 inner = mix(vec3(0.05, 0.22, 0.2), vec3(0.2, 0.5, 0.45), smoothstep(-3.4, 3.4, lp.y)); // smoky green glass
  float core = exp(-abs(lp.x) * 6.0) * (0.2 + 0.5 * uBass) * step(0.5, abs(n.z)); // a light seam inside
  vec3 env = zgSky(r);
  if (r.y < 0.0) env = vec3(0.85, 0.87, 0.85); // the white floor in the reflection
  float sheen = smoothstep(0.05, 0.0, abs(lp.x + lp.y * 0.18 - 0.25 + 0.4 * sin(uTime * 0.2)) - 0.06); // sliding glass sheen
  vec3 col = mix(inner, env, fres) + vec3(0.7, 1.0, 0.9) * core + vec3(1.0) * sheen * 0.25 * step(0.5, abs(n.z));
  col += pow(max(dot(r, zgSun()), 0.0), 120.0) * 2.0;
  vec3 e = ZG_MONO_B - abs(lp);
  float e2 = max(min(e.x, e.y), max(min(e.x, e.z), min(e.y, e.z)));
  col += vec3(0.85, 1.0, 0.95) * smoothstep(0.04, 0.0, e2) * 0.6; // polished edges
  return col;
}
vec3 zgStoneCol(vec3 p, vec3 rd, vec3 n) {
  vec3 r = reflect(rd, n);
  float dif = max(dot(n, zgSun()), 0.0);
  vec3 col = vec3(0.92, 0.93, 0.9) * (0.45 + 0.55 * dif) + vec3(0.6, 0.75, 0.7) * 0.15 * (1.0 - n.y);
  return col + pow(max(dot(r, zgSun()), 0.0), 40.0) * 0.6 + zgSky(r) * 0.08;
}
/* first hit without reflections */
vec3 zgShade(vec3 ro, vec3 rd) {
  vec3 n; float kind;
  float t = zgHit(ro, rd, n, kind);
  if (kind < 0.5) return zgSky(rd);
  vec3 p = ro + rd * t;
  vec3 col;
  if (kind < 1.5) col = zgMono(p, rd, n);
  else if (kind < 2.5) col = zgStoneCol(p, rd, n);
  else if (kind < 3.5) col = zgFloor(p) * (0.72 + 0.28 * zgShadow(p));
  else col = vec3(0.3, 0.5, 0.46);
  return mix(col, zgSky(rd), 1.0 - exp(-t * 0.012));
}
vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  vec2 q = uv();
  float t = uTime * 0.06;
  vec3 ro = vec3(sin(t) * 3.0, 3.1 + sin(t * 1.3) * 0.3, -4.5 + cos(t * 0.8) * 0.8);
  vec3 rd = lookAt(ro, vec3(sin(t * 0.7) * 0.8, 1.9, 10.0)) * normalize(vec3(q, 1.3));
  vec3 n; float kind;
  float tH = zgHit(ro, rd, n, kind);
  vec3 col;
  if (kind == 4.0) {
    vec3 p = ro + rd * tH;
    // ripple rings: a new one at each beat, older ones still spreading
    vec2 c = vec2(0.0, 6.5);
    vec2 dv = p.xz - c;
    float r = length(dv);
    float age = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // beat phase, unclamped: Calm's x0.3 pulse only shifts it
    float h = 0.0;
    for (int k = 0; k < 3; k++) {
      float ak = age + float(k);                     // ring k is as old as ring k - 1 a beat later: no jump on the beat
      float x = r - ak * 2.2;
      h += cos(x * 9.0) * exp(-x * x * 6.0) * exp(-ak * 0.75) * smoothstep(3.3, 2.0, ak) * (0.5 + 0.6 * uBass);
    }
    vec2 slope = dv / max(r, 1e-3) * h * 0.22 + (vec2(noise(p.xz * 1.5 + uTime * 0.2), noise(p.xz * 1.5 - uTime * 0.2)) - 0.5) * 0.015;
    vec3 wn = normalize(vec3(slope.x, 1.0, slope.y));
    vec3 rr = reflect(rd, wn);
    float fres = 0.55 + 0.45 * pow(1.0 - max(dot(wn, -rd), 0.0), 5.0);
    col = mix(vec3(0.06, 0.22, 0.2), zgShade(p, rr), fres);
    col += vec3(1.0) * pow(max(dot(rr, zgSun()), 0.0), 200.0) * 1.5;
    col = mix(col, zgSky(rd), 1.0 - exp(-tH * 0.012));
  } else if (kind == 3.0) {
    // polished stone: a faint blurred mirror of the scene
    vec3 p = ro + rd * tH;
    col = zgShade(ro, rd);
    float fres = 0.06 + 0.3 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    col = mix(col, zgShade(p + vec3(0.0, 0.001, 0.0), reflect(rd, vec3(0.0, 1.0, 0.0))), fres);
  } else col = zgShade(ro, rd);
  gl_FragColor = vec4(pow(cfRoll(col), vec3(1.05)), 1.0);
}
` };
