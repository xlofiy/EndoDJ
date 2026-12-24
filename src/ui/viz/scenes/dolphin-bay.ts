import type { Scene } from '../scene';

/** Dolphin Bay: glossy dolphins leap out of a sunlit tropical sea on the downbeats, with spray and a hexagon lens flare */
export const DOLPHIN_BAY: Scene = { id: 'dolphins', name: 'Dolphin Bay', glsl: `
vec3 dbP0, dbP1, dbP2;   // dolphin centres
vec2 dbA0, dbA1, dbA2;   // (heading sign, pitch angle)

float dbSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float dbEll(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
float dbCap(vec3 p, vec3 a, vec3 b, float ra, float rb) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
/* one stylised dolphin, nose along +x, back along +y */
float dbBody(vec3 q) {
  float d = dbEll(q, vec3(1.1, 0.33, 0.3));
  d = dbSmin(d, dbCap(q, vec3(-0.7, 0.02, 0.0), vec3(-1.6, 0.1, 0.0), 0.2, 0.05), 0.2);   // tail stock
  d = dbSmin(d, dbCap(q, vec3(0.9, -0.06, 0.0), vec3(1.42, -0.1, 0.0), 0.11, 0.06), 0.12); // beak
  d = dbSmin(d, dbEll(q - vec3(-1.68, 0.1, 0.0), vec3(0.17, 0.035, 0.42)), 0.06);           // flukes
  vec3 f = q - vec3(-0.2, 0.36, 0.0); f.x += f.y * 0.9;                                        // swept dorsal fin
  d = dbSmin(d, dbEll(f, vec3(0.2, 0.26, 0.035)), 0.08);
  vec3 s = vec3(q.x - 0.35 + abs(q.z) * 0.5, q.y + 0.2 + abs(q.z) * 0.3, abs(q.z) - 0.3);      // flippers
  return dbSmin(d, dbEll(s, vec3(0.2, 0.03, 0.12)), 0.06);
}
float dbLocal(vec3 p, vec3 c, vec2 a) {
  vec3 q = p - c;
  q.x *= a.x; // swim left or right
  float cs = cos(a.y), sn = sin(a.y);
  q.xy = mat2(cs, -sn, sn, cs) * q.xy; // pitch along the arc
  return dbBody(q);
}
float dbMap(vec3 p) { return min(dbLocal(p, dbP0, dbA0), min(dbLocal(p, dbP1, dbA1), dbLocal(p, dbP2, dbA2))); }
vec3 dbNormal(vec3 p) {
  vec2 e = vec2(0.004, -0.004);
  return normalize(e.xyy * dbMap(p + e.xyy) + e.yyx * dbMap(p + e.yyx) + e.yxy * dbMap(p + e.yxy) + e.xxx * dbMap(p + e.xxx));
}
/* march only between the entry and exit of the dolphins' bounding spheres */
float dbSphereIn(vec3 ro, vec3 rd, vec3 c, float r, inout float t1) {
  vec3 oc = ro - c;
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return 1e9;
  h = sqrt(h);
  t1 = max(t1, -b + h);
  return max(-b - h, 0.0);
}
float dbMarch(vec3 ro, vec3 rd, int steps) {
  float t1 = 0.0;
  float t0 = min(dbSphereIn(ro, rd, dbP0, 2.0, t1), min(dbSphereIn(ro, rd, dbP1, 2.0, t1), dbSphereIn(ro, rd, dbP2, 2.0, t1)));
  if (t0 > 1e8) return 1e9;
  float t = t0;
  for (int i = 0; i < 70; i++) {
    if (i >= steps) break;
    float h = dbMap(ro + rd * t);
    if (h < 0.002 * t) return t;
    t += h;
    if (t > t1) break;
  }
  return 1e9;
}
/* where dolphin k is: one leap every bar, 2.4 beats long, starting on the downbeat (k staggers the pod) */
vec3 dbPose(float bt, float k, out vec2 ang, out float u, out vec2 seed) {
  float b = bt - k; // the lead dolphin leaps on the downbeat, the others on the next beats
  float cyc = floor(b / 4.0);
  seed = vec2(cyc, k);
  u = mod(b, 4.0) / 2.4 - 0.1;
  float dir = hash(seed + 0.5) > 0.5 ? 1.0 : -1.0;
  float H = 1.6 + hash(seed + 2.0) * 1.0 + uBass * 0.8;
  float L = 6.0;
  vec3 c = vec3((hash(seed) - 0.5) * 10.0 + k * 2.5 * dir, 0.0, 14.0 + hash(seed + 1.0) * 8.0 + k * 2.0);
  c.x += dir * (u - 0.5) * L;
  c.y = -0.9 + (H + 0.9) * 4.0 * u * (1.0 - u);
  if (u > 1.1) c.y = -20.0; // resting under water until the next bar
  ang = vec2(dir, atan((H + 0.9) * 4.0 * (1.0 - 2.0 * u), L));
  return c;
}
vec3 dbSky(vec3 rd) {
  float s = max(dot(rd, sunDir()), 0.0);
  // a soft warm sun instead of the shared 5x disc, which blew a wide flat patch out under the flare
  vec3 col = aeroSky(rd, 0.0) + vec3(0.5, 0.34, 0.0) * pow(s, 600.0); // warm, little blue (the sky round it already fills blue); peaks only at the centre
  col += vec3(0.12, 0.05, -0.06) * exp(-max(rd.y, 0.0) * 12.0) * pow(s, 3.0); // golden horizon under the sun
  col += vec3(1.0, 0.6, 0.25) * pow(s, 40.0) * 0.12; // warm glow around the sun
  // a hazy green island on the horizon, to the right of the sun
  float az = atan(rd.x, rd.z);
  float ih = (0.045 * exp(-pow((az - 0.25) * 5.0, 2.0)) + 0.02 * exp(-pow((az - 0.42) * 9.0, 2.0))) * (0.85 + 0.3 * noise(vec2(az * 40.0, 0.0)));
  if (rd.y > 0.0 && rd.y < ih - 0.004) col = mix(vec3(0.25, 0.62, 0.42), vec3(0.72, 0.86, 0.92), 0.55 + rd.y * 4.0);
  return col;
}
float dbHex(vec2 p, float r) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y) - r; }
vec3 dbShade(vec3 p, vec3 rd) {
  vec3 n = dbNormal(p);
  vec3 sun = sunDir();
  vec3 r = reflect(rd, n);
  float dif = max(dot(n, sun), 0.0);
  vec3 alb = mix(vec3(0.85, 0.9, 0.95), vec3(0.28, 0.45, 0.68), smoothstep(-0.35, 0.15, n.y)); // pale belly
  float fres = 0.08 + 0.92 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
  vec3 col = alb * (0.35 + 0.9 * dif) + vec3(0.0, 0.12, 0.18);
  col = mix(col, dbSky(r), fres * 0.75);
  return col + vec3(1.0, 0.95, 0.85) * pow(max(dot(r, sun), 0.0), 50.0) * 2.0; // wet glint
}

void main() {
  vec2 q = uv();
  float t = uTime;
  // beat clock: whole beats plus the phase recovered from the pulse; free-running at 120 bpm without a grid
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  float bt = (uBeat == 0.0 && uPulse < 0.001) ? t * 2.0 : uBeat + ph;

  vec3 sun = sunDir();
  vec3 ro = vec3(sin(t * 0.05) * 2.0, 2.3 + sin(t * 0.3) * 0.15, 0.0);
  vec3 ta = ro + vec3(sun.x * 10.0 + 2.5, 1.6, 10.0);
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, 1.5));

  float u0, u1, u2; vec2 s0, s1, s2;
  dbP0 = dbPose(bt, 0.0, dbA0, u0, s0);
  dbP1 = dbPose(bt, 1.0, dbA1, u1, s1);
  dbP2 = dbPose(bt, 2.0, dbA2, u2, s2);

  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float tD = dbMarch(ro, rd, 70);
  vec3 col;
  if (tD < tW) {
    col = dbShade(ro + rd * tD, rd);
  } else if (tW < 1e8) {
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * 0.35;
    float wt = t * 0.6;
    float amp = 0.11 * (1.0 + 0.6 * uBass);
    vec3 n = normalize(vec3((noise(w + wt) - 0.5) * amp + sin(p.x * 0.7 + t * 1.3) * 0.03,
                            1.0,
                            (noise(w * 1.7 - wt + 3.1) - 0.5) * amp + sin(p.z * 0.9 + t) * 0.04));
    vec3 r = reflect(rd, n);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    vec3 water = mix(vec3(0.0, 0.3, 0.5), vec3(0.0, 0.66, 0.8), smoothstep(40.0, 5.0, tW)); // #00B4D8 up close
    // dolphins under the surface show through the clear water
    if (tD < 1e8) water = mix(water, vec3(0.05, 0.3, 0.45), 0.6 * exp(-(tD - tW) * 0.8));
    vec3 refl = clouds(p, r, dbSky(r));
    float tR = dbMarch(p + vec3(0.0, 0.01, 0.0), r, 40); // the leaping dolphins in the mirror
    if (tR < 1e8) refl = dbShade(p + r * tR, r) * 0.9;
    col = mix(water, refl, fres);
    col += vec3(1.0, 0.85, 0.6) * pow(max(dot(r, sun), 0.0), 300.0) * 6.0; // sun glitter path
    // foam rings where each dolphin breaks the surface
    for (int k = 0; k < 3; k++) {
      vec3 c = k == 0 ? dbP0 : (k == 1 ? dbP1 : dbP2);
      vec2 a = k == 0 ? dbA0 : (k == 1 ? dbA1 : dbA2);
      float u = k == 0 ? u0 : (k == 1 ? u1 : u2);
      float cx = c.x - a.x * (u - 0.5) * 6.0;
      for (int e = 0; e < 2; e++) {
        float ue = e == 0 ? 0.12 : 0.88;
        float age = u - ue;
        if (age < 0.0 || age > 0.5) continue;
        vec2 sp = vec2(cx + a.x * (ue - 0.5) * 6.0, c.z);
        float rr = length((p.xz - sp) * vec2(1.0, 1.4));
        float ring = smoothstep(0.25, 0.0, abs(rr - 0.3 - age * 3.0)) * (1.0 - age * 2.0);
        col = mix(col, vec3(0.95, 1.0, 1.0), ring * (0.5 + 0.4 * noise(p.xz * 6.0)));
      }
    }
    col = mix(col, vec3(0.82, 0.92, 1.0), 1.0 - exp(-tW * 0.012));
  } else {
    col = clouds(ro, rd, dbSky(rd));
  }

  // --- spray droplets thrown up where the dolphins leave and re-enter the water ---
  float tO = min(tD, tW);
  for (int k = 0; k < 3; k++) {
    vec3 c = k == 0 ? dbP0 : (k == 1 ? dbP1 : dbP2);
    vec2 a = k == 0 ? dbA0 : (k == 1 ? dbA1 : dbA2);
    float u = k == 0 ? u0 : (k == 1 ? u1 : u2);
    float cx = c.x - a.x * (u - 0.5) * 6.0;
    for (int e = 0; e < 2; e++) {
      float ue = e == 0 ? 0.12 : 0.88;
      float age = (u - ue) * 2.4;
      if (age < 0.0 || age > 1.0) continue;
      vec3 sp = vec3(cx + a.x * (ue - 0.5) * 6.0, 0.0, c.z);
      // the whole burst fits in a sphere of radius 4 around (sp + 1.5 up): skip its droplets when the ray misses that
      vec3 ob = ro - sp - vec3(0.0, 1.5, 0.0);
      float bb = dot(ob, rd);
      if (bb * bb - dot(ob, ob) + 16.0 < 0.0) continue;
      for (int j = 0; j < 7; j++) {
        vec2 h = vec2(float(j), float(k * 2 + e));
        float an = hash(h) * 6.283;
        vec3 v = vec3(cos(an) * (0.6 + hash(h + 1.0)), 2.2 + hash(h + 2.0) * 1.6, sin(an) * (0.6 + hash(h + 1.0)));
        vec3 dp = sp + v * age * 1.4 - vec3(0.0, 4.0 * age * age, 0.0);
        float r = 0.07 * (1.0 - age * 0.6);
        vec3 oc = ro - dp;
        float b = dot(oc, rd), hh = b * b - dot(oc, oc) + r * r;
        if (hh > 0.0 && -b < tO && dp.y > -0.1) {
          vec3 n = normalize(ro + rd * (-b - sqrt(hh)) - dp);
          col = mix(col, vec3(0.9, 0.97, 1.0) + pow(max(dot(reflect(rd, n), sun), 0.0), 20.0) * 2.0, 0.8 * (1.0 - age));
        }
      }
    }
  }

  // --- lens flare: halo, streak and ghost hexagons along the line through the centre ---
  vec3 cs = transpose3(cam) * sun;
  if (cs.z > 0.0) {
    vec2 sp = cs.xy / cs.z * 1.5;
    vec2 dq = q - sp;
    col += vec3(1.0, 0.85, 0.6) * (exp(-length(dq) * 14.0) * 0.12 + exp(-abs(dq.y) * 150.0 - abs(dq.x) * 3.0) * 0.15) * 1.1; // steady: it is the sun
    for (int k = 1; k < 6; k++) {
      float fk = float(k);
      vec2 gp = sp * (1.0 - fk * 0.42);
      float rad = 0.04 + 0.03 * fract(fk * 0.618);
      float hx = dbHex(q - gp, rad);
      vec3 tint = mix(vec3(0.4, 1.0, 0.9), hue2rgb(uHue + fk * 0.13), 0.5);
      col += tint * (smoothstep(0.012, 0.0, hx) * 0.07 + smoothstep(0.004, 0.0, abs(hx)) * 0.06) * 0.85;
    }
  }

  col *= 1.0 + 0.025 * (0.5 - 0.5 * cos(6.2832 * fract(bt))); // a slow swell, half a beat wide
  float m = max(max(col.r, col.g), col.b);
  if (m > 0.85) col *= (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m; // roll off highlights, keep the hue
  gl_FragColor = vec4(col, 1.0);
}
` };
