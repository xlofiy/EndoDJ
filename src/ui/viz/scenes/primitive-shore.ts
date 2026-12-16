import type { Scene } from '../scene';

/**
 * Primitive Shore: the classic 90s landscape-renderer demo. A chrome sphere, a glass cube, a glass ring and a
 * glossy cone stand on a calm mirror sea under a big sky; a fractal coastline closes the horizon and a huge
 * half-sunk chrome sphere sits far out at sea. The camera cycles three lenses: wide and low, long telephoto,
 * god's-eye tilting down to the horizon.
 */
export const PRIMITIVE_SHORE: Scene = { id: 'primitives', name: 'Primitive Shore', glsl: `
const float PS_R = 170.0; // the coastline: a ring of mountains round the origin, drawn on a cylinder
const vec3 PS_S = vec3(-2.4, 1.6, 0.9);   // chrome sphere, r 1.6
const vec3 PS_B = vec3(1.1, 0.85, 2.8);   // glass cube, half size 0.85
const vec3 PS_T = vec3(2.5, 0.3, -1.0);   // glass ring floating flat: R 1.2, r 0.36
const vec3 PS_K = vec3(-0.4, 2.9, -3.0);  // cone apex, height 2.9
const vec3 PS_H = vec3(-62.0, -5.0, 72.0); // the huge chrome sphere far out at sea, r 17
float psClock() {
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0);
  return (uBeat == 0.0 && uPulse < 0.001) ? uTime * 2.0 : uBeat + ph;
}
float psFbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
/* coastline height at the point of the ring at angle a (sampled on a circle: no seam) */
float psCoastH(float a) {
  vec2 c = vec2(cos(a), sin(a));
  float mask = smoothstep(0.32, 0.6, noise(c * 1.6 + 3.0));
  return mask * (4.0 + 38.0 * pow(psFbm3(c * 4.0 + 7.0), 1.6) * 1.8);
}
/* sky with drifting cumulus, cheap: 3 octaves */
vec3 psSky(vec3 rd) {
  vec3 col = aeroSky(rd);
  col += vec3(1.0, 0.85, 0.65) * pow(1.0 - max(rd.y, 0.0), 8.0) * 0.12;
  if (rd.y > 0.02) {
    vec2 p = rd.xz / rd.y * 0.9 + vec2(uTime * 0.01, 0.0);
    float c = psFbm3(p);
    if (c > 0.48) {
      float d = smoothstep(0.48, 0.8, c);
      float lit = smoothstep(0.48, 0.8, c + 0.6 * (noise(p + sunDir().xz * 0.08) - noise(p)));
      vec3 cl = mix(vec3(0.62, 0.72, 0.88), vec3(1.0, 0.99, 0.96), clamp(1.0 - (lit - d) * 3.0, 0.0, 1.0));
      col = mix(col, cl, d * smoothstep(0.02, 0.2, rd.y) * 0.9);
    }
  }
  return col;
}
/* the mountain ring as seen along rd from ro (inside the ring): rgb, coverage */
vec4 psCoast(vec3 ro, vec3 rd) {
  float a = dot(rd.xz, rd.xz);
  if (a < 1e-5) return vec4(0.0);
  float b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - PS_R * PS_R;
  float t = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
  vec3 p = ro + rd * t;
  if (p.y < -0.5 || p.y > 62.0) return vec4(0.0); // the ridge tops out near 60: sky pixels skip the atan and noise
  float ang = atan(p.z, p.x);
  float H = psCoastH(ang);
  if (p.y > H) return vec4(0.0);
  float u = ang * PS_R * 0.07, v = p.y * 0.09;
  float f = psFbm3(vec2(u, v) + vec2(0.0, -u * 0.3));
  float lit = clamp(0.55 + (f - 0.5 * noise(vec2(u + 0.25, v + 0.2) + vec2(0.0, -u * 0.3)) - 0.25) * 4.0, 0.0, 1.0);
  float hr = p.y / max(H, 1.0);
  vec3 col = mix(vec3(0.24, 0.5, 0.26), vec3(0.55, 0.5, 0.44), smoothstep(0.35, 0.7, hr + (f - 0.5) * 0.5));
  col = mix(col, vec3(0.97, 0.98, 1.0), smoothstep(30.0, 34.0, p.y + f * 6.0));
  col = mix(vec3(0.9, 0.86, 0.7), col, smoothstep(0.3, 1.2, p.y)); // beach
  col *= 0.55 + 0.6 * lit;
  col = mix(col, vec3(0.72, 0.86, 0.97), 0.18 + 0.3 * smoothstep(110.0, 230.0, t)); // aerial haze
  return vec4(col, 1.0);
}
/* sky behind the coast */
vec3 psFar(vec3 ro, vec3 rd) {
  vec4 c = psCoast(ro, rd);
  return mix(psSky(rd), c.rgb, c.a);
}
/* the sea without the objects: what chrome and glass reflect */
vec3 psEnv(vec3 ro, vec3 rd) {
  if (rd.y >= 0.0) return psFar(ro, rd);
  vec3 p = ro + rd * (-ro.y / rd.y);
  vec3 r = vec3(rd.x, -rd.y, rd.z);
  float fr = 0.25 + 0.75 * pow(1.0 - r.y, 5.0);
  return mix(vec3(0.04, 0.3, 0.42), psFar(p, r), fr);
}
float psSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 o = ro - c;
  float b = dot(o, rd), h = b * b - dot(o, o) + r * r;
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : 1e9;
}
/* glass ring and cone: a short sphere trace inside their bounding spheres */
float psSdf(vec3 p, out float m) {
  vec3 q = p - PS_T;
  float dt = length(vec2(length(q.xz) - 1.2, q.y)) - 0.36;
  vec3 k = p - PS_K;
  float dk = max(dot(vec2(0.9516, 0.3074), vec2(length(k.xz), k.y)), -2.9 - k.y);
  m = dt < dk ? 3.0 : 4.0;
  return min(dt, dk);
}
vec2 psBound(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 o = ro - c;
  float b = dot(o, rd), h = b * b - dot(o, o) + r * r;
  if (h < 0.0) return vec2(1e9, -1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
/* nearest object: t, material (1 chrome, 2 glass cube, 3 glass ring, 4 cone, 5 huge chrome), normal */
float psObjects(vec3 ro, vec3 rd, float bob, out float mat, out vec3 n) {
  mat = 0.0; n = vec3(0.0, 1.0, 0.0);
  float tb = 1e9;
  vec3 sc = PS_S + vec3(0.0, bob, 0.0);
  float t = psSphere(ro, rd, sc, 1.6);
  if (t < tb) { tb = t; mat = 1.0; n = normalize(ro + rd * t - sc); }
  t = psSphere(ro, rd, PS_H, 17.0);
  if (t < tb) { tb = t; mat = 5.0; n = normalize(ro + rd * t - PS_H); }
  // cube, turned 0.5 rad about y: slab test in its frame
  float cs = 0.8776, sn = 0.4794;
  vec3 o = ro - PS_B - vec3(0.0, bob * 0.6, 0.0);
  vec3 lo = vec3(cs * o.x - sn * o.z, o.y, sn * o.x + cs * o.z);
  vec3 ld = vec3(cs * rd.x - sn * rd.z, rd.y, sn * rd.x + cs * rd.z);
  vec3 inv = 1.0 / ld;
  vec3 t1 = (-0.85 - lo) * inv, t2 = (0.85 - lo) * inv;
  vec3 tn = min(t1, t2), tf = max(t1, t2);
  float tN = max(max(tn.x, tn.y), tn.z), tF = min(min(tf.x, tf.y), tf.z);
  if (tN < tF && tN > 0.0 && tN < tb) {
    tb = tN; mat = 2.0;
    vec3 ln = -sign(ld) * step(tn.yzx, tn) * step(tn.zxy, tn);
    n = vec3(cs * ln.x + sn * ln.z, ln.y, -sn * ln.x + cs * ln.z);
  }
  vec2 bt = psBound(ro, rd, PS_T, 1.6), bk = psBound(ro, rd, PS_K - vec3(0.0, 1.45, 0.0), 1.9);
  float t0 = max(min(bt.y > 0.0 ? bt.x : 1e9, bk.y > 0.0 ? bk.x : 1e9), 0.0);
  float t3 = max(bt.y, bk.y);
  if (t3 > 0.0 && t0 < tb) {
    float s = t0, m;
    for (int i = 0; i < 26; i++) {
      float d = psSdf(ro + rd * s, m);
      if (d < 0.004) {
        if (s < tb) {
          tb = s; mat = m;
          vec3 p = ro + rd * s; vec2 e = vec2(0.003, 0.0); float mm;
          n = normalize(vec3(psSdf(p + e.xyy, mm) - psSdf(p - e.xyy, mm), psSdf(p + e.yxy, mm) - psSdf(p - e.yxy, mm), psSdf(p + e.yyx, mm) - psSdf(p - e.yyx, mm)));
        }
        break;
      }
      s += d;
      if (s > t3 || s > tb) break;
    }
  }
  return tb;
}
vec3 psShade(vec3 p, vec3 rd, vec3 n, float mat) {
  vec3 L = sunDir();
  vec3 r = reflect(rd, n);
  float fr = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
  vec3 env = psEnv(p + n * 0.01, r);
  float sp = pow(max(dot(r, L), 0.0), 90.0);
  vec3 col;
  if (mat == 1.0 || mat == 5.0) {
    col = env * vec3(0.92, 0.95, 1.0) + vec3(1.0, 0.95, 0.85) * sp * 1.5;
    if (mat == 5.0) col = mix(col, vec3(0.74, 0.87, 0.97), 0.3); // far away: haze
  } else if (mat == 4.0) {
    float dif = max(dot(n, L), 0.0);
    col = vec3(0.35, 0.78, 0.24) * (0.4 + 0.75 * dif) + mix(vec3(0.0), env, 0.12 + 0.6 * fr) + vec3(1.0) * sp * 0.9;
  } else {
    // glass: the world bent through it, tinted aqua, with a fresnel mirror on top
    vec3 tint = mat == 2.0 ? vec3(0.55, 0.85, 1.0) : vec3(0.5, 1.0, 0.9);
    vec3 th = psEnv(p, refract(rd, n, 0.8)) * tint * 0.9;
    col = mix(th, env, 0.15 + 0.8 * fr) + vec3(1.0) * sp * 1.2;
    col += tint * 0.12 * max(dot(n, L), 0.0);
  }
  return col;
}
/* ripples and contact shade of one object standing in the water at c (radius cr) */
void psRing(vec2 pw, vec2 c, float cr, float bt, vec2 sd, inout vec2 g, inout float shade) {
  vec2 d = pw - c;
  float l = length(d), rr = l - cr;
  float a = exp(-max(rr, 0.0) * 0.7) * smoothstep(-0.05, 0.1, rr);
  g += d / max(l, 0.01) * cos(rr * 5.0 - bt * 1.6) * a * 0.05;
  shade = max(shade, smoothstep(0.9, -0.3, length(d + sd) - cr));
}
/* camera framing i (0 wide and low, 1 telephoto, 2 god's-eye tilting down) at hold progress f:
   radius, height, target height, focal length */
vec4 psFrame(float i, float f) {
  if (i < 0.5) return vec4(6.6 - 0.4 * f, 0.55 + 0.25 * f, 1.5, 0.62);
  if (i < 1.5) return vec4(54.0 - 4.0 * f, 2.6, 1.6, 4.6);
  return vec4(4.0 + 11.0 * f, 17.0 - 9.0 * f, 0.8, 1.5);
}
void main() {
  vec2 q = uv();
  float bt = psClock();
  float x = fract(bt);
  float bob = 0.06 * sin(x * 3.14159) * sin(x * 3.14159) * (0.6 + 0.4 * clamp(uBass, 0.0, 1.0)); // 0 at both ends of the beat

  float cyc = uTime / 45.0;
  float k = floor(cyc), f = fract(cyc);
  float w = smoothstep(0.68, 1.0, f);
  vec4 fa = psFrame(mod(k, 3.0), f), fb = psFrame(mod(k + 1.0, 3.0), 0.0);
  vec4 fr = mix(fa, fb, w);
  float yaw = uTime * 0.035 + 0.6;
  vec3 ro = vec3(sin(yaw) * fr.x, fr.y, cos(yaw) * fr.x);
  vec3 ta = vec3(0.0, fr.z, 0.0);
  float wide = 1.0 - smoothstep(0.62, 1.4, fr.w);
  float roll = 0.07 * sin(uTime * 0.05) * wide; // a slow tilt, only with the wide lens
  q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q;
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, fr.w));

  float mat; vec3 n;
  float to = psObjects(ro, rd, bob, mat, n);
  float tw = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec3 col;
  if (to < tw) {
    col = psShade(ro + rd * to, rd, n, mat);
  } else if (tw < 1e8) {
    vec3 p = ro + rd * tw;
    // calm swell plus rings spreading from everything that stands in the water; they ride the beat clock
    vec2 g = vec2(cos(p.x * 0.9 + p.z * 0.4 + uTime * 0.6), cos(p.z * 1.1 - p.x * 0.3 + uTime * 0.5)) * 0.012;
    float shade = 0.0;
    vec2 sd = sunDir().xz * 0.6;
    if (tw < 45.0) { // the rings are tiny and far away beyond this
      psRing(p.xz, PS_S.xz, 1.6, bt, sd, g, shade); psRing(p.xz, PS_B.xz, 1.1, bt, sd, g, shade);
      psRing(p.xz, PS_T.xz, 1.56, bt, sd, g, shade); psRing(p.xz, PS_K.xz, 0.95, bt, sd, g, shade);
    }
    float calm = exp(-tw * 0.025);
    vec3 wn = normalize(vec3(-g.x * calm, 1.0, -g.y * calm)); // calm far out: no shimmer
    vec3 r = reflect(rd, wn);
    float fres = 0.3 + 0.7 * pow(1.0 - max(dot(-rd, wn), 0.0), 5.0);
    float m2; vec3 n2;
    float tr = 1e9;
    if (tw < 40.0) tr = psObjects(p + r * 0.01, r, bob, m2, n2);
    else { tr = psSphere(p, r, PS_H, 17.0); m2 = 5.0; n2 = normalize(p + r * tr - PS_H); } // far out only the huge sphere can show
    vec3 refl = tr < 1e8 ? psShade(p + r * tr, r, n2, m2) : psFar(p, r);
    vec3 deep = mix(vec3(0.1, 0.55, 0.62), vec3(0.03, 0.28, 0.44), smoothstep(5.0, 40.0, tw) * (1.0 + rd.y * 0.6));
    deep *= 1.0 - 0.35 * shade;
    col = mix(deep, refl, fres);
    col += vec3(1.0, 0.95, 0.85) * pow(max(dot(r, sunDir()), 0.0), 300.0) * 2.0 * (1.0 - shade);
    float gl = max(dot(r, sunDir()), 0.0); // sun glitter: tiny glints on the swell around the sun path
    col += vec3(1.0, 0.97, 0.88) * gl * gl * gl * smoothstep(0.78, 0.95, noise(p.xz * 5.0 + vec2(uTime * 0.3, 0.0))) * 0.5 * (1.0 - shade) * exp(-tw * 0.02);
    col = mix(col, vec3(0.76, 0.89, 0.98), smoothstep(40.0, 175.0, tw) * 0.55);
  } else {
    col = psFar(ro, rd);
  }
  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.2);
  col *= 1.0 - 0.22 * dot(q, q);
  col *= 1.0 + 0.03 * sin(x * 3.14159); // a soft swell, no flash
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(col, 1.0);
}
` };
