import type { Scene } from '../scene';

/** Aero Home: a glossy handheld floating over Aero water, its home screen a grid of glassy rounded-square
 *  icons (original pictograms: sun, note, cloud, bubble, leaf, wave, flower, globe) that rock and hop in sync
 *  on the beat clock; a glass dock with mirrored icons. 2.5D: one ray-plane hit, one icon per pixel. */
export const AERO_HOME: Scene = { id: 'home', name: 'Aero Home', glsl: `
const vec2 AH_BODY = vec2(0.62, 1.18);   // phone half size
const float AH_RAD = 0.16;               // body corner radius
const float AH_TH = 0.07;                // body thickness (front face at z = 0)
const vec2 AH_SCR = vec2(0.52, 0.86);    // screen half size
const float AH_CW = 0.26;                // icon cell width (4 columns)
const float AH_IH = 0.093;               // icon half size
const float AH_DOCK = -0.56;             // dock top edge (screen y)
const float AH_DOCKY = -0.67;           // dock icon centre
const float AH_WATER = -1.5;
/* small-angle sin / cos (|x| < 0.8): SwiftShader pays for every per-pixel transcendental */
vec2 ahSC(float x) { float x2 = x * x; return vec2(x * (1.0 - x2 / 6.0 * (1.0 - x2 / 20.0)), 1.0 - x2 * 0.5 * (1.0 - x2 / 12.0 * (1.0 - x2 / 30.0))); }

float ahBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
/* beat clock: whole beats plus the phase recovered from the pulse; free-running at 120 bpm without a grid */
float ahClock() {
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0);
  return (uBeat == 0.0 && uPulse < 0.001) ? uTime * 2.0 : uBeat + ph;
}
/* the pictogram of icon k in icon space u (-1..1): coverage 0..1 */
float ahGlyph(float k, vec2 u, float e) {
  float r = length(u), d;
  if (k < 0.5) {        // sun: disc and 8 rays
    float a = atan(u.y, u.x) * 1.2732;   // 8 / (2 pi)
    float ray = abs(fract(a + 0.5) - 0.5) * r * 0.8 - 0.06;
    d = min(r - 0.3, max(ray, abs(r - 0.56) - 0.13));
  } else if (k < 1.5) { // note: head, stem, flag
    vec2 h = u - vec2(-0.14, -0.4);
    d = length(h * vec2(0.9, 1.25)) - 0.27;
    d = min(d, ahBox(u - vec2(0.08, 0.06), vec2(0.06, 0.46), 0.03));
    vec2 fq = u - vec2(0.26, 0.36); fq.y += fq.x * 0.6;
    d = min(d, ahBox(fq, vec2(0.17, 0.09), 0.05));
  } else if (k < 2.5) { // cloud: three puffs on a flat base
    d = min(min(length(u - vec2(-0.28, -0.12)) - 0.26, length(u - vec2(0.08, 0.06)) - 0.36), length(u - vec2(0.38, -0.14)) - 0.22);
    d = max(d, -0.36 - u.y);
  } else if (k < 3.5) { // bubble: ring and a highlight
    d = min(abs(r - 0.5) - 0.07, length(u - vec2(-0.2, 0.2)) - 0.1);
  } else if (k < 4.5) { // leaf: a vesica at 45 degrees with a rib
    vec2 l = mat2(0.7071, -0.7071, 0.7071, 0.7071) * u;
    d = length(vec2(abs(l.x) + 0.5, l.y)) - 0.85;
    d = max(d, -max(abs(l.x) - 0.025, abs(l.y) - 0.5));
  } else if (k < 5.5) { // waves: two sine bands
    float w = u.y - 0.16 * sin(u.x * 4.5 + 0.6);
    d = min(abs(w - 0.22), abs(w + 0.22)) - 0.09;
    d = max(d, abs(u.x) - 0.68);
  } else if (k < 6.5) { // flower: six petals around a hole
    float a = atan(u.y, u.x);
    d = max(r - 0.42 - 0.14 * cos(a * 6.0), 0.14 - r);
  } else {              // globe: disc with meridian and parallels cut out
    d = r - 0.58;
    float g = min(min(abs(length(u * vec2(2.2, 1.0)) - 0.58), abs(u.x)), min(abs(u.y), abs(abs(u.y) - 0.3)));
    d = max(d, 0.045 - g);
    d = min(d, abs(r - 0.58) - 0.04);
  }
  return smoothstep(e, -e, d);
}
/* icon colours: top and bottom of the glossy gradient */
void ahPal(float k, out vec3 a, out vec3 b) {
  if (k < 0.5)      { a = vec3(1.0, 0.86, 0.30); b = vec3(0.96, 0.46, 0.08); }
  else if (k < 1.5) { a = vec3(0.86, 0.55, 0.98); b = vec3(0.45, 0.16, 0.70); }
  else if (k < 2.5) { a = vec3(0.55, 0.85, 1.0);  b = vec3(0.10, 0.45, 0.88); }
  else if (k < 3.5) { a = vec3(0.45, 0.95, 0.92); b = vec3(0.02, 0.55, 0.62); }
  else if (k < 4.5) { a = vec3(0.70, 0.95, 0.40); b = vec3(0.16, 0.58, 0.12); }
  else if (k < 5.5) { a = vec3(0.35, 0.62, 1.0);  b = vec3(0.04, 0.18, 0.62); }
  else if (k < 6.5) { a = vec3(1.0, 0.62, 0.70); b = vec3(0.86, 0.20, 0.40); }
  else              { a = vec3(0.50, 0.90, 0.70); b = vec3(0.05, 0.45, 0.48); }
}
/* one glossy icon at centre c (rest position) with pictogram k: rgb and coverage; sh = drop shadow */
vec4 ahIcon(vec2 s, vec2 c, float k, float sgn, vec3 w, float e, out float sh) {
  float hop = abs(w.x), sq = w.z;
  vec2 sc = ahSC(sgn * w.y * (0.06 + 0.02 * uBass));                     // tick-tock: one side per beat
  vec2 q = s - c - vec2(0.0, hop * 0.022 - AH_IH);                       // pivot at the icon's foot
  q = mat2(sc.y, -sc.x, sc.x, sc.y) * q;
  q = vec2(q.x / (1.0 + 0.07 * sq), q.y / (1.0 - 0.08 * sq) - AH_IH);
  float d = ahBox(q, vec2(AH_IH), 0.036);
  sh = (1.0 - smoothstep(-0.01, 0.022, ahBox(q + vec2(0.0, 0.014 + hop * 0.02), vec2(AH_IH), 0.036))) * 0.4;
  float cov = smoothstep(e, -e, d);
  if (cov <= 0.0) return vec4(0.0);
  vec2 u = q / AH_IH;
  vec3 a, b; ahPal(k, a, b);
  vec3 col = mix(b, a, smoothstep(-1.0, 0.9, u.y));
  col = mix(col, vec3(1.0), ahGlyph(k, u * 1.25, e * 12.0) * 0.93);
  col *= 1.0 - 0.35 * smoothstep(-0.03, 0.0, d) * smoothstep(0.2, -0.6, u.y);        // bevel: darker lower rim
  col += vec3(0.9) * smoothstep(-0.02, 0.0, d) * smoothstep(0.0, 0.8, u.y) * 0.5;     // lit upper rim
  float gl = smoothstep(-0.1 - e * 12.0, -0.1, u.y - 0.32 * u.x * u.x) * smoothstep(-0.035, -0.012, -d - 0.0);
  col = mix(col, vec3(1.0), gl * (0.18 + 0.3 * smoothstep(-0.1, 1.0, u.y)));          // the arched gloss
  return vec4(col, cov);
}
/* the Aero wallpaper: teal to grass gradient, a soft swoosh, a few drifting bubbles */
vec3 ahWall(vec2 s) {
  vec3 col = mix(vec3(0.20, 0.62, 0.36), vec3(0.10, 0.42, 0.78), smoothstep(-0.9, 0.9, s.y));
  float w = s.y - 0.18 * sin(s.x * 2.4 + uTime * 0.3) + 0.1;
  float g1 = max(1.0 - w * w * 25.0, 0.0), g2 = max(1.0 - w * w * 600.0, 0.0);
  col += vec3(0.65, 1.0, 0.85) * g1 * g1 * 0.35 + vec3(0.8, 1.0, 0.9) * g2 * g2 * 0.3;
  vec2 g = s * 5.0 + vec2(0.0, -uTime * 0.12);
  vec2 cl = floor(g);
  float h = hash(cl);
  float r = length(fract(g) - 0.5 - (vec2(hash(cl + 3.1), h) - 0.5) * 0.4);
  col += vec3(0.8, 0.95, 1.0) * step(0.6, h) * (smoothstep(0.17, 0.14, r) * smoothstep(0.08, 0.15, r) * 0.25);
  return col;
}
/* glossy surroundings for reflections: the sky, the sea below */
vec3 ahEnv(vec3 r) {
  return r.y > 0.0 ? aeroSky(r) : mix(vec3(0.6, 0.85, 0.95), vec3(0.05, 0.36, 0.52), min(-r.y * 4.0, 1.0));
}
/* the front face: screen with icons and dock, black glass bezel, chrome rim. full = false: reflection detail */
vec3 ahFront(vec2 p, vec3 rd, float dist, bool full) {
  float e = dist / (uRes.y * 1.6) * 1.5 / max(-rd.z, 0.25);   // about a pixel on the face
  vec3 env = ahEnv(reflect(rd, vec3(0.0, 0.0, 1.0)));
  float f1 = 1.0 - max(-rd.z, 0.0), fres = f1 * f1;
  fres = 0.04 + 0.5 * fres * fres;
  vec2 s = p - vec2(0.0, 0.04);
  float ds = ahBox(s, AH_SCR, 0.015);
  vec3 col = vec3(0.015, 0.02, 0.03);
  if (ds < e) {
    vec3 sc = ahWall(s);
    float bc = ahClock();
    // the wiggle, shared by every icon: hop lands on each beat, rock swaps side each beat, squash at landing
    vec2 sw = vec2(sin(3.14159 * bc), cos(3.14159 * bc));
    vec3 w = vec3(sw, 1.0 - smoothstep(0.0, 0.14, abs(fract(bc + 0.5) - 0.5)));
    if (!full) {
      sc = mix(sc, vec3(0.75, 0.85, 0.9), 0.25);   // icons blur to an average in the ripples
    } else if (s.y > AH_DOCK) {
      vec2 g = vec2(floor(s.x / AH_CW + 2.0), floor((0.8 - s.y) / 0.3));
      if (g.y < 4.0) {
        vec2 c = vec2((g.x - 1.5) * AH_CW, 0.8 - (g.y + 0.5) * 0.3);
        float k = mod(g.x + g.y * 3.0, 8.0), sh;
        vec4 ic = ahIcon(s, c, k, mod(g.x + g.y, 2.0) * 2.0 - 1.0, w, e, sh);
        sc = mix(sc * (1.0 - sh), ic.rgb, ic.a);
      }
    } else {
      // the glass dock: a lit shelf, icons mirrored in it
      float gx = clamp(floor(s.x / AH_CW + 2.0), 0.0, 3.0);
      vec2 c = vec2((gx - 1.5) * AH_CW, AH_DOCKY);
      float k = mod(gx * 3.0 + 2.0, 8.0), sgn = mod(gx, 2.0) * 2.0 - 1.0, sh;
      float fl = AH_DOCKY - AH_IH;
      sc = mix(sc, vec3(0.78, 0.88, 0.95), 0.45 + 0.3 * smoothstep(AH_DOCK - 0.12, AH_DOCK, s.y));
      sc += vec3(1.0) * smoothstep(0.012, 0.0, abs(s.y - AH_DOCK + 0.006)) * 0.5;
      if (s.y < fl) {
        vec4 rf = ahIcon(vec2(s.x, 2.0 * fl - s.y), c, k, sgn, w, e, sh);
        sc = mix(sc, rf.rgb, rf.a * 0.38 * smoothstep(-0.86, fl, s.y));
        sc = mix(sc, vec3(0.62, 0.76, 0.86), 0.3);   // the dock's lower glass
      } else {
        vec4 ic = ahIcon(s, c, k, sgn, w, e, sh);
        sc = mix(sc, ic.rgb, ic.a);
      }
    }
    col = mix(col, sc, smoothstep(e, -e, ds));
  }
  col = mix(col, env, fres);
  col += env * 0.10 * smoothstep(-0.02, 0.02, p.y + p.x * 0.45 - 0.3);   // the diagonal glass gloss, fixed to the face
  float db = ahBox(p, AH_BODY, AH_RAD);
  col = mix(col, mix(vec3(0.55, 0.6, 0.66), env, 0.6) * 1.1, smoothstep(-0.03, -0.022, db)); // chrome rim
  return col;
}
/* hit the phone (front face or chrome side): ok = 0 miss, 1 front, 2 side; returns t */
float ahHit(vec3 ro, vec3 rd, out vec3 n, out float ok) {
  ok = 0.0; n = vec3(0.0, 0.0, 1.0);
  if (rd.z >= 0.0 || ro.z <= 0.0) return 1e9;
  float t = -ro.z / rd.z;
  vec2 p = ro.xy + rd.xy * t;
  float d = ahBox(p, AH_BODY, AH_RAD);
  if (d < 0.0) { ok = 1.0; return t; }
  float l = length(rd.xy), t1 = (-AH_TH - ro.z) / rd.z;
  if (d > (t1 - t) * l) return 1e9;   // the slab is too thin to reach this far
  for (int i = 0; i < 6; i++) {      // 2D sphere trace along the extruded outline
    t += d / l;
    if (t > t1) return 1e9;
    p = ro.xy + rd.xy * t;
    d = ahBox(p, AH_BODY, AH_RAD);
    if (d < 0.002) {
      vec2 q = abs(p) - AH_BODY + AH_RAD;
      vec2 g = q.x > 0.0 && q.y > 0.0 ? normalize(q) : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
      n = vec3(g * sign(p), 0.0);
      ok = 2.0; return t;
    }
  }
  return 1e9;
}
vec3 ahShadeSide(vec3 rd, vec3 n) {
  return mix(vec3(0.6, 0.65, 0.7), ahEnv(reflect(rd, n)), 0.7);
}
void main() {
  // one camera orbit per 96 s of scene clock; harmonics from one sin/cos pair
  vec2 sa = vec2(sin(uTime * 0.0654), cos(uTime * 0.0654));
  float s2 = 2.0 * sa.x * sa.y, c2 = sa.y * sa.y - sa.x * sa.x;
  vec2 yaw = ahSC(0.62 * sa.x);                                                         // left to right
  vec2 pit = ahSC(-0.2 + 0.52 * smoothstep(-0.6, 1.0, s2 * 0.62 + c2 * 0.78));        // a low hero shot from just over the water, then over the grid
  float dist = 5.1 - 0.7 * (4.0 * sa.y * sa.y * sa.y - 3.0 * sa.y);                   // dolly on cos(3a)
  vec3 ta = vec3(0.0, -0.02, 0.0);
  vec3 ro = ta + dist * vec3(yaw.x * pit.y, pit.x, yaw.y * pit.y);
  vec2 v = uv();
  vec2 rl = ahSC(0.05 * s2);
  v = mat2(rl.y, -rl.x, rl.x, rl.y) * v;
  vec3 fw = -vec3(yaw.x * pit.y, pit.x, yaw.y * pit.y), rt = vec3(-yaw.y, 0.0, yaw.x); // lookAt without normalizes
  vec3 rd = normalize(v.x * rt + v.y * cross(fw, rt) + 1.6 * fw);
  vec3 po = ro - vec3(0.0, 0.05 * sin(uTime * 0.5), 0.0);  // the phone floats

  vec3 n; float ok;
  float t = ahHit(po, rd, n, ok);
  vec3 col;
  if (ok > 1.5) col = ahShadeSide(rd, n);
  else if (ok > 0.5) col = ahFront(po.xy + rd.xy * t, rd, t, true);
  else if (rd.y > 0.0) {
    col = aeroSky(rd);
    vec2 cp = ro.xz + rd.xz * (40.0 / rd.y);
    float c = smoothstep(0.5, 0.85, 0.65 * noise(cp * 0.03 + vec2(uTime * 0.02, 0.0)) + 0.35 * noise(cp * 0.09));
    col = mix(col, vec3(1.0), c * smoothstep(0.0, 0.2, rd.y) * 0.8);
  } else {
    // the sea: analytic swell fading with distance (no moire), sky and phone in its mirror
    float tw = (AH_WATER - ro.y) / rd.y;
    vec3 wp = ro + rd * tw;
    vec2 sl = vec2(sin(wp.x * 1.3 + wp.z * 0.4 + uTime * 0.7), sin(wp.z * 1.9 - wp.x * 0.7 + uTime * 0.9)) * (0.05 / (1.0 + tw * 0.15));
    vec3 wn = normalize(vec3(sl.x, 1.0, sl.y));
    vec3 rr = reflect(rd, wn);
    float f1 = 1.0 - max(-rd.y, 0.0), fres = f1 * f1;
    fres = 0.06 + 0.94 * fres * fres * f1;
    vec3 refl = mix(vec3(0.80, 0.93, 1.0), vec3(0.10, 0.42, 0.86), sqrt(max(rr.y, 0.0)));  // sky without the sun's pow
    vec3 wo = wp + po - ro;
    vec3 n2; float ok2;
    float t2 = ahHit(wo, rr, n2, ok2);
    if (ok2 > 1.5) refl = ahShadeSide(rr, n2);
    else if (ok2 > 0.5) refl = ahFront(wo.xy + rr.xy * t2, rr, t2 + tw, false);
    col = mix(vec3(0.02, 0.30, 0.42), refl, fres);
    col += vec3(1.0, 0.95, 0.8) * pow(max(dot(rr, sunDir()), 0.0), 60.0) * 0.6;   // sun glitter
    col = mix(col, vec3(0.75, 0.9, 0.98), smoothstep(-0.03, 0.0, rd.y) * 0.6);  // horizon haze
  }
  col += vec3(1.0, 0.92, 0.75) * pow(max(dot(rd, sunDir()), 0.0), 8.0) * 0.12;     // soft sun bloom
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; }
  gl_FragColor = vec4(col, 1.0);
}
` };
