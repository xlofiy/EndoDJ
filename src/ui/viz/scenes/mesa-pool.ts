import type { Scene } from '../scene';

/** Mesa Pool: classic Bryce desert - terraced sandstone mesas round a glassy turquoise pool with a floating chrome sphere;
 * a slow dolly zoom (wide lens up close <-> long lens far back) keeps the sphere's size while the mesas swell and recede */
export const MESA_POOL: Scene = { id: 'mesa', name: 'Mesa Pool', glsl: `
const float MP_FLAT = 100.0; // open desert floor out to this radius: the camera orbits well inside it
const float MP_POOL = 22.0;
const float MP_R = 4.0;     // the sphere's radius
vec3 mpSun() { return normalize(vec3(-0.55, 0.42, 0.72)); }
float mpFbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
/* terraced mesas: a plateau mask cut into four tiers with steep risers, beyond the open floor */
float mpHeight(vec2 p) {
  float v = smoothstep(0.3, 0.58, noise(p * 0.011) * 0.7 + noise(p * 0.027 + 3.1) * 0.3) * smoothstep(MP_FLAT, MP_FLAT + 40.0, length(p));
  float tiers = v * 4.0;
  float h = (floor(tiers) + smoothstep(0.66, 0.92, fract(tiers))) * 9.0;
  return h;
}
vec3 mpNormal(vec2 p) {
  float e = 0.3, h = mpHeight(p);
  return normalize(vec3(h - mpHeight(p + vec2(e, 0.0)), e, h - mpHeight(p + vec2(0.0, e))));
}
vec3 mpSphereC() { return vec3(0.0, 6.5 + 0.6 * sin(uTime * 0.4) + 0.5 * uBass, 0.0); }
vec3 mpSky(vec3 rd) {
  // powers by multiplying: pow() costs a log and an exp
  vec3 col = mix(vec3(0.86, 0.95, 0.98), vec3(0.08, 0.52, 0.82), sqrt(max(rd.y, 0.0)));
  float s = max(dot(rd, mpSun()), 0.0);
  float hz = 1.0 - max(rd.y, 0.0); hz *= hz; hz *= hz;
  col += vec3(1.0, 0.75, 0.45) * hz * hz * 0.15; // warm desert horizon
  float s2 = s * s, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s32 = s16 * s16; // ^700 = ^512 ^128 ^32 ^16 ^8 ^4
  float s128 = s32 * s32; s128 *= s128;
  float s512 = s128 * s128; s512 *= s512;
  col += vec3(1.0, 0.9, 0.7) * (s512 * s128 * s32 * s16 * s8 * s4 * 5.0 + s16 * s8 * s4 * s2 * 0.3 + s4 * 0.12);
  if (rd.y > 0.02) {
    vec2 p = rd.xz / rd.y;
    float c = smoothstep(0.55, 0.8, mpFbm3(p * 0.9 + vec2(uTime * 0.01, 2.0)));
    col = mix(col, vec3(1.0, 0.98, 0.95), c * 0.8 * smoothstep(0.02, 0.2, rd.y));
  }
  return col;
}
/* what the sphere and pool see below the horizon: floor, the pool, a reddish band of distant mesas */
vec3 mpGroundFake(vec3 p, vec3 r) {
  if (r.y > 0.0) {
    vec3 col = mpSky(r);
    return mix(col, vec3(0.82, 0.48, 0.3), 0.6 * smoothstep(0.14, 0.02, r.y + 0.08 * noise(vec2(atan(r.x, r.z) * 5.0, 0.0))));
  }
  vec2 g = p.xz + r.xz * (-p.y / r.y);
  vec3 col = length(g) < MP_POOL ? mix(vec3(0.1, 0.62, 0.72), mpSky(vec3(r.x, -r.y, r.z)), 0.4) : vec3(0.93, 0.70, 0.48);
  return mix(col, vec3(0.85, 0.72, 0.6), smoothstep(-0.1, 0.0, r.y));
}
float mpSphereHit(vec3 ro, vec3 rd) {
  vec3 oc = ro - mpSphereC();
  float b = dot(oc, rd), c = dot(oc, oc) - MP_R * MP_R, h = b * b - c;
  return h > 0.0 ? -b - sqrt(h) : -1.0;
}
vec3 mpChrome(vec3 p, vec3 rd) {
  vec3 n = normalize(p - mpSphereC());
  vec3 r = reflect(rd, n);
  vec3 col = mpGroundFake(p, r) * vec3(0.92, 0.95, 1.0);
  float g = max(dot(r, mpSun()), 0.0), g8 = g * g; g8 *= g8; g8 *= g8; // ^200 = ^128 ^64 ^8
  float g64 = g8 * g8; g64 *= g64; g64 *= g64;
  return col + vec3(1.0, 0.95, 0.85) * g64 * g64 * g64 * g8 * 2.0;
}
vec3 mpMesa(vec3 p) {
  vec3 n = mpNormal(p.xz);
  float b = p.y * 0.55 + noise(p.xz * 0.02) * 0.6;
  // sandstone strata: rust, orange, cream bands
  vec3 col = mix(vec3(0.60, 0.18, 0.08), vec3(0.96, 0.54, 0.24), smoothstep(-0.6, 0.6, sin(b * 1.4)));
  col = mix(col, vec3(0.96, 0.84, 0.64), smoothstep(0.75, 1.0, sin(b * 0.9 + 1.0)) * 0.5);
  col = mix(col, vec3(0.93, 0.68, 0.45), smoothstep(0.8, 0.95, n.y)); // sandy tier tops
  float dif = max(dot(n, mpSun()), 0.0);
  return col * (0.6 + 0.6 * dif) + vec3(0.08, 0.05, 0.04); // warm bounce light keeps the shade side sandstone, not grey
}
vec3 mpFloor(vec3 p, vec3 rd) {
  float r = length(p.xz);
  vec3 sc = mpSphereC();
  // soft round sphere shadow: distance from the shadow ray to the sphere centre
  vec3 L = mpSun();
  vec3 oc = sc - p;
  float occ = smoothstep(MP_R * 1.1, MP_R * 0.6, length(oc - L * max(dot(oc, L), 0.0)));
  if (r < MP_POOL) {
    vec2 w = p.xz * 0.3 + vec2(uTime * 0.15, uTime * 0.1);
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.03, 1.0, (noise(w + 3.7) - 0.5) * 0.03));
    vec3 rr = reflect(rd, n);
    float ts = mpSphereHit(p, rr);
    vec3 refl = ts > 0.0 ? mpChrome(p + rr * ts, rr) : mpSky(rr);
    float depth = smoothstep(MP_POOL, MP_POOL * 0.3, r);
    vec3 body = mix(vec3(0.35, 0.9, 0.85), vec3(0.04, 0.5, 0.66), depth);
    float f1 = 1.0 - max(-rd.y, 0.0), f2 = f1 * f1;
    float fres = ts > 0.0 ? 0.85 : 0.1 + 0.6 * f2 * f2 * f1; // the sphere's mirror image stays crisp
    vec3 pc = mix(body * (1.0 - 0.35 * occ), refl, fres);
    pc += vec3(1.0, 0.97, 0.9) * smoothstep(0.84, 0.97, noise(w * 6.0 + 1.3)) * fres * 0.3 * smoothstep(0.0, 0.3, rr.y); // sun-sparkle on the water
    return pc;
  }
  vec3 col = mix(vec3(0.94, 0.76, 0.54), vec3(0.88, 0.66, 0.45), noise(p.xz * 0.2));
  col = mix(vec3(0.96, 0.92, 0.84), col, smoothstep(MP_POOL + 1.0, MP_POOL + 2.0, r)); // pale stone rim
  col *= 0.95 + 0.1 * sin(p.x * 0.5 + noise(p.xz * 0.3) * 4.0) * 0.5; // wind ripples
  return col * (1.0 - 0.45 * occ);
}
void main() {
  vec2 q = uv();
  // dolly zoom (~100 s cycle): distance and focal length change together, so the sphere keeps its size
  float k = smoothstep(0.0, 1.0, 0.5 + 0.5 * sin(uTime * 0.063));
  float D = mix(15.0, 78.0, k);
  float focal = D * 0.055;
  float a = 0.75 + 0.7 * sin(uTime * 0.025); // a slow swing that keeps the sun to the side: lit mesas with relief, the sun drifting into the wide shots
  vec3 sc = mpSphereC();
  vec3 ro = vec3(sin(a) * D, mix(3.0, 5.5, k), cos(a) * D);
  mat3 cam = lookAt(ro, vec3(0.0, mix(2.5, 5.0, k), 0.0)); // up close the lens tips down to catch the sphere in the pool
  vec3 rd = cam * normalize(vec3(q.x + 0.22, q.y, focal)); // lens shift: the sphere sits left of centre
  vec3 col;
  float tHit = 1e9;
  // mesas: march from where the ray leaves the open floor
  float b = dot(ro.xz, rd.xz), rr = dot(rd.xz, rd.xz), c = dot(ro.xz, ro.xz) - MP_FLAT * MP_FLAT;
  float tm = (-b + sqrt(max(b * b - rr * c, 0.0))) / max(rr, 1e-4);
  float tFloor = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  if (tm < tFloor && ro.y + rd.y * tm < 37.0) {
    float d = tm, dPrev = tm;
    for (int i = 0; i < 36; i++) {
      vec3 p = ro + rd * d;
      float dh = p.y - mpHeight(p.xz);
      if (dh < 0.004 * d) { tHit = d; break; }
      if (p.y > 37.0 && rd.y > 0.0) break; // above the highest tier
      dPrev = d;
      d += max(dh * 0.6, 0.022 * d + 0.5); // low rays cross long stretches of open floor: a floor on the step size
      if (d > min(tFloor, 420.0)) break;
    }
    if (tHit < 1e8) { // the big steps overshoot into cliffs: bisect back to the wall
      float lo = dPrev, hi = tHit;
      for (int j = 0; j < 3; j++) {
        float m = 0.5 * (lo + hi);
        vec3 p = ro + rd * m;
        if (p.y < mpHeight(p.xz)) hi = m; else lo = m;
      }
      tHit = hi;
    }
  }
  float ts = mpSphereHit(ro, rd);
  if (ts > 0.0 && ts < min(tHit, tFloor)) {
    col = mpChrome(ro + rd * ts, rd);
    tHit = ts;
  } else if (tHit < 1e8) {
    col = mpMesa(ro + rd * tHit);
  } else if (tFloor < 1e8) {
    col = mpFloor(ro + rd * tFloor, rd);
    tHit = tFloor;
  } else col = mpSky(rd);
  if (tHit < 1e8) col = mix(col, vec3(0.84, 0.88, 0.92), 1.0 - exp(-tHit * 0.0012)); // dry desert haze
  col *= 1.0 + 0.03 * (0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0))); // a slow swell, half a beat wide (a raw uPulse flashed on the beat)
  col += vec3(1.0, 0.85, 0.6) * 0.06 * clamp(dot(rd, mpSun()) * 2.0 - 1.0, 0.0, 1.0); // soft warm bloom toward the sun
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(col * (1.22186 + col * (-0.42822 + col * 0.20992)), 1.0); // pow(col, 0.92) within 1 / 255: no log and exp per channel
}
` };
