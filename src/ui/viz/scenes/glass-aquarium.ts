import type { Scene } from '../scene';

/**
 * Glass Aquarium: a deep, clear tank seen from its floor. A school of glossy fish circles in a slow
 * vortex, light shafts and the bright window of the surface above, caustics dancing on rippled sand,
 * glossy pebble domes and glass bubbles rising. The lens cycles: the eye of the vortex looking straight
 * up, a long low look across the floor, and a look down from just under the surface.
 */
export const GLASS_AQUARIUM: Scene = { id: 'aquarium', name: 'Glass Aquarium', glsl: `
const float AQ_TOP = 30.0;
const vec3 AQ_L = vec3(0.27, 0.92, 0.28); // light from above (normalised)
vec3 aqFog(vec3 rd) {
  return mix(vec3(0.01, 0.13, 0.3), vec3(0.12, 0.6, 0.78), smoothstep(-0.4, 0.9, rd.y));
}
/* caustics: two drifting ridge-noise webs multiplied, bright thin lines where they cross */
float aqCaustic(vec2 p) {
  float a = 1.0 - abs(2.0 * noise(p * 0.55 + vec2(uTime * 0.21, uTime * 0.13)) - 1.0);
  float b = 1.0 - abs(2.0 * noise(p * 0.55 * 1.37 + vec2(-uTime * 0.17, uTime * 0.19) + 4.1) - 1.0);
  return pow(a, 6.0) + pow(b, 6.0) + 1.5 * pow(a * b, 4.0);
}
/* the school: 6 rings of 9 fish circling the tank's axis, inner rings a little faster (like a real school) */
const int AQ_RINGS = 6;
const float AQ_N = 9.0;
const float AQ_SP = 0.6981; // 2 pi / AQ_N
vec4 aqRing(float k) { // radius, height, phase of fish 0, 0
  float r = 5.0 + 4.5 * fract(k * 0.618 + 0.3) + uBass * 0.5; // the school widens a little with the bass
  return vec4(r, 5.0 + k * 3.1, uTime * (0.55 - (5.0 + 4.5 * fract(k * 0.618 + 0.3)) * 0.025) + k * 1.3, 0.0);
}
/* ray vs ellipsoid (centre c, axes T U S with radii e): t or 1e9, local hit point in lp */
float aqEll(vec3 ro, vec3 rd, vec3 c, vec3 T, vec3 U, vec3 S, vec3 e, out vec3 lp) {
  vec3 o = ro - c;
  vec3 lo = vec3(dot(o, T), dot(o, U), dot(o, S)) / e;
  vec3 ld = vec3(dot(rd, T), dot(rd, U), dot(rd, S)) / e;
  float A = dot(ld, ld), B = dot(lo, ld), C = dot(lo, lo) - 1.0, h = B * B - A * C;
  lp = vec3(0.0);
  if (h < 0.0) return 1e9;
  float t = (-B - sqrt(h)) / A;
  if (t < 0.0) return 1e9;
  lp = lo + ld * t;
  return t;
}
/* one fish (ring k, index j): body and tail ellipsoids, if nearer than best */
void aqFishHit(vec3 ro, vec3 rd, vec4 rg, float k, float j, inout float best, inout vec3 n, inout vec2 info) {
  j = mod(j, AQ_N);
  float a = rg.z + j * AQ_SP;
  vec3 c = vec3(cos(a) * rg.x, rg.y + 0.7 * sin(uTime * 0.9 + j * 2.3 + k), sin(a) * rg.x);
  vec3 T = vec3(-sin(a), 0.0, cos(a));
  vec3 oc = ro - c + T * 0.35;
  float b = dot(oc, rd);
  if (b * b - dot(oc, oc) + 2.2 < 0.0) return; // misses a sphere around body and tail
  vec3 S = vec3(T.z, 0.0, -T.x), U = vec3(0.0, 1.0, 0.0), lp;
  vec3 e = vec3(1.15, 0.38, 0.2);
  float t = aqEll(ro, rd, c, T, U, S, e, lp);
  if (t < best) { best = t; n = normalize(T * lp.x / e.x + U * lp.y / e.y + S * lp.z / e.z); info = vec2(lp.x, 0.0); }
  float w = 0.35 * sin(uTime * 7.0 + j * 1.7 + k); // the tail fin beats steadily
  vec3 T2 = normalize(T + S * w), S2 = vec3(T2.z, 0.0, -T2.x);
  vec3 e2 = vec3(0.38, 0.36, 0.05);
  t = aqEll(ro, rd, c - T * 1.35, T2, U, S2, e2, lp);
  if (t < best) { best = t; n = normalize(S2 * sign(lp.z) + T2 * lp.x * 0.3); info = vec2(-1.0, 1.0); }
}
/* the nearest fish: only the two fish of each ring next to where the ray crosses that ring */
float aqSchool(vec3 ro, vec3 rd, out vec3 n, out vec2 info) {
  float best = 1e9;
  n = vec3(0.0, 1.0, 0.0);
  info = vec2(0.0);
  float A = dot(rd.xz, rd.xz), B = dot(ro.xz, rd.xz), C0 = dot(ro.xz, ro.xz);
  for (int i = 0; i < AQ_RINGS; i++) {
    float k = float(i);
    vec4 rg = aqRing(k);
    if (abs(rd.y) > 0.5) { // steep ray: where it crosses the ring's height
      float t = (rg.y - ro.y) / rd.y;
      if (t > 0.0) {
        vec3 p = ro + rd * t;
        float f = floor((atan(p.z, p.x) - rg.z) / AQ_SP);
        aqFishHit(ro, rd, rg, k, f, best, n, info);
        aqFishHit(ro, rd, rg, k, f + 1.0, best, n, info);
      }
    } else { // flat ray: where it enters and leaves the ring's cylinder, if that is near the ring's height
      float h = B * B - A * (C0 - rg.x * rg.x);
      if (h > 0.0) {
        float sq = sqrt(h);
        for (int s = 0; s < 2; s++) {
          float t = (-B + (s == 0 ? -sq : sq)) / A;
          vec3 p = ro + rd * t;
          if (t > 0.0 && abs(p.y - rg.y) < 1.6) {
            float f = floor((atan(p.z, p.x) - rg.z) / AQ_SP);
            aqFishHit(ro, rd, rg, k, f, best, n, info);
            aqFishHit(ro, rd, rg, k, f + 1.0, best, n, info);
          }
        }
      }
    }
  }
  return best;
}
vec3 aqFishShade(vec3 p, vec3 rd, vec3 n, vec2 info) {
  float y = n.y;
  vec3 back = mix(vec3(0.05, 0.3, 0.6), hue2rgb(fract(uHue + 0.55)) * 0.5, 0.2);
  vec3 col = mix(vec3(0.85, 0.93, 0.98), back, smoothstep(-0.1, 0.5, y));           // silver belly, blue back
  col = mix(col, vec3(1.0, 0.75, 0.2), smoothstep(0.08, 0.0, abs(y - 0.1)) * 0.6 * step(info.y, 0.5)); // a gold side line
  if (info.y > 0.5) col = vec3(1.0, 0.72, 0.25);                                      // gold tail
  float dif = 0.35 + 0.65 * max(dot(n, AQ_L), 0.0);
  vec3 r = reflect(rd, n);
  dif += 0.35 * max(-n.y, 0.0); // light bounced up from the sand onto the belly
  col = col * dif + vec3(0.9, 1.0, 1.0) * pow(max(dot(r, AQ_L), 0.0), 40.0) * 0.8;
  col += aqFog(r) * pow(1.0 - max(dot(-rd, n), 0.0), 3.0) * 0.5;                     // glossy rim
  return col;
}
/* pebble domes on the floor: at most one per 16-unit cell, kept inside it (none near the centre), part buried */
vec4 aqDome(vec2 cell) {
  float h = hash(cell + 0.37);
  float r = 1.5 + 3.0 * hash(cell + 8.8);
  vec2 c = (cell + 0.5) * 16.0 + (vec2(hash(cell + 2.1), hash(cell + 5.3)) - 0.5) * (15.0 - 2.0 * r);
  if (h < 0.35 || length(c) < 17.0) return vec4(0.0);
  return vec4(c.x, -r * 0.35, c.y, r);
}
float aqDomes(vec3 ro, vec3 rd, float tmax, out vec3 n, out vec2 hc) {
  n = vec3(0.0, 1.0, 0.0);
  hc = vec2(0.0);
  vec2 inv = 1.0 / (rd.xz + vec2(1e-6));
  float t = 0.0;
  for (int i = 0; i < 12; i++) {
    if (t > tmax) break;
    vec2 p = ro.xz + rd.xz * (t + 0.01);
    vec2 cell = floor(p / 16.0);
    vec4 s = aqDome(cell);
    if (s.w > 0.0) {
      vec3 oc = ro - s.xyz;
      float b = dot(oc, rd), h = b * b - dot(oc, oc) + s.w * s.w;
      if (h > 0.0) {
        float th = -b - sqrt(h);
        if (th > 0.0 && th < tmax) { n = normalize(ro + rd * th - s.xyz); hc = cell; return th; }
      }
    }
    vec2 ex = (step(0.0, rd.xz) * 16.0 - (p - cell * 16.0)) * inv;
    t += min(ex.x, ex.y) + 0.01;
  }
  return tmax;
}
vec3 aqSand(vec3 p, float shade) {
  float rip = sin(p.x * 1.1 + sin(p.z * 0.35) * 2.0) * 0.5 + 0.5;
  vec3 col = mix(vec3(0.72, 0.7, 0.58), vec3(0.95, 0.9, 0.74), rip * 0.5 + 0.5 * noise(p.xz * 0.7));
  col *= 0.5 + 0.3 * rip;
  col += vec3(0.75, 1.0, 1.0) * aqCaustic(p.xz) * 0.45 * shade;
  return col;
}
/* the surface from below: the bright window overhead, mirror-dark beyond it */
vec3 aqSurface(vec3 p, vec3 rd) {
  vec2 w = p.xz * 0.12 + vec2(uTime * 0.05, uTime * 0.03);
  vec3 n = normalize(vec3((noise(w) - 0.5) * 0.5, -1.0, (noise(w + 3.7) - 0.5) * 0.5));
  float c = dot(rd, -n);
  float win = smoothstep(0.62, 0.8, c);                                    // Snell's window
  vec3 sky = mix(vec3(0.55, 0.9, 1.0), vec3(1.0, 0.98, 0.9), pow(max(dot(rd, AQ_L), 0.0), 30.0));
  return mix(vec3(0.03, 0.3, 0.45) + aqCaustic(p.xz * 0.6) * 0.06, sky, win);
}
void main() {
  vec2 q = uv();
  float sw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  // framings (R, height, target height, focal), eased one into the next (~150 s cycle)
  float ph = mod(uTime / 50.0, 3.0);
  float k = smoothstep(0.65, 1.0, fract(ph));
  int seg = int(ph);
  vec4 F0 = vec4(1.5, 1.2, 28.0, 0.8), F1 = vec4(30.0, 2.2, 8.0, 1.5), F2 = vec4(11.0, 27.5, 4.0, 1.1);
  vec4 A = seg == 0 ? F0 : (seg == 1 ? F1 : F2);
  vec4 B = seg == 0 ? F1 : (seg == 1 ? F2 : F0);
  vec4 F = mix(A, B, k);
  float az = uTime * 0.04;
  vec3 ro = vec3(cos(az) * F.x, F.y, sin(az) * F.x);
  vec3 ta = vec3(cos(az + 2.0) * 5.0, F.z, sin(az + 2.0) * 5.0); // aim past the axis: never straight up (lookAt needs a horizon)
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, F.w));
  vec3 col;
  float tF = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float tS = rd.y > 0.0 ? (AQ_TOP - ro.y) / rd.y : 1e9;
  float tEnd = min(min(tF, tS), 140.0);
  vec3 dn;
  vec2 dc;
  float tD = aqDomes(ro, rd, tEnd, dn, dc);
  vec3 fn;
  vec2 info;
  float tf = aqSchool(ro, rd, fn, info);
  float tHit = min(tD, tEnd);
  if (tf < tHit) {
    tHit = tf;
    col = aqFishShade(ro + rd * tf, rd, fn, info);
  } else if (tD < tEnd) {
    // glossy pebble domes: tinted, catching the surface light
    vec3 p = ro + rd * tD;
    vec3 tint = mix(vec3(0.15, 0.75, 0.55), vec3(0.2, 0.5, 0.95), hash(dc + 1.7));
    vec3 r = reflect(rd, dn);
    float fres = 0.1 + 0.9 * pow(1.0 - max(dot(-rd, dn), 0.0), 4.0);
    col = tint * (0.3 + 0.6 * max(dot(dn, AQ_L), 0.0)) + vec3(0.8, 1.0, 1.0) * aqCaustic(p.xz + dn.xz * 2.0) * 0.18 * dn.y;
    col = mix(col, aqFog(r), fres * 0.7);
    col += vec3(0.9, 1.0, 1.0) * pow(max(dot(r, AQ_L), 0.0), 60.0) * 0.9;
  } else if (tF < tS && tF < 1e8) {
    vec3 p = ro + rd * tF;
    col = aqSand(p, 1.0);
  } else if (tS < 1e8) {
    col = aqSurface(ro + rd * tS, rd);
    tHit = tS * 0.55; // the surface is lit: less fog
  } else col = aqFog(rd);
  // the water: fog towards deep blue (bluer and darker with distance)
  if (tHit < 1e8) col = mix(col, aqFog(rd), 1.0 - exp(-min(tHit, 400.0) * 0.022));
  // light shafts: bright streaks from the surface, sampled along the ray
  float shaft = 0.0;
  float tMax = min(tHit, 50.0);
  for (int i = 0; i < 4; i++) {
    float s = (float(i) + 0.5 + 0.5 * hash(q * 91.0 + float(i))) / 4.0 * tMax;
    vec3 p = ro + rd * s;
    vec2 sp = p.xz - AQ_L.xz / AQ_L.y * (AQ_TOP - p.y); // where this point's light entered the surface
    shaft += pow(noise(sp * 0.18 + vec2(uTime * 0.04, 0.0)), 4.0) * smoothstep(0.0, 14.0, p.y + 6.0);
  }
  col += vec3(0.5, 0.9, 1.0) * shaft / 4.0 * 0.5 * (tMax / 50.0);
  // glass bubbles rising in a few columns
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 bc = vec2(cos(fi * 1.9 + 0.5), sin(fi * 1.9 + 0.5)) * (6.0 + fi * 2.5);
    vec3 c = vec3(bc.x, mod(uTime * 2.2 + fi * 5.7, 32.0) - 1.0, bc.y);
    float br = 0.22 + 0.12 * hash(vec2(fi, 3.3)) + uHigh * 0.06;
    vec3 oc = ro - c;
    float b = dot(oc, rd), h = b * b - dot(oc, oc) + br * br;
    if (h > 0.0 && -b - sqrt(h) < tHit && -b > 0.0) {
      float e = sqrt(h) / br; // 1 at the centre, 0 at the rim
      vec3 film = 0.5 + 0.5 * cos(6.2832 * (e * 1.5 + vec3(0.0, 0.33, 0.67)));
      col = mix(col, film * 0.9 + 0.2, pow(1.0 - e, 2.0) * 0.7);
      col += vec3(0.9) * pow(1.0 - e, 6.0) * 0.4;
    }
  }
  col *= 1.0 + sw * 0.025;
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; }
  gl_FragColor = vec4(col, 1.0);
}
` };
