import type { Scene } from '../scene';

/** Aero Reef: clear aqua water over a sandy reef, caustics, light shafts, glossy bubbles and tropical fish */
export const UNDERWATER: Scene = { id: 'underwater', name: 'Aero Reef', glsl: `
const float REEF_SURF = 11.0;
vec3 reefLight() { return normalize(vec3(0.25, 1.0, 0.35)); }

/* sandy dunes plus round coral mounds in a jittered grid */
float reefCoral(vec2 p, out vec2 cell) {
  cell = floor(p / 5.0);
  vec2 jit = vec2(hash(cell), hash(cell + 3.1)) * 2.0 - 1.0;
  vec2 l = p - (cell + 0.5) * 5.0 - jit * 0.7; // jitter + radius stay inside the cell: no cut edges
  float k = hash(cell + 7.7);
  float R = 0.9 + k * 0.85;
  float r2 = dot(l, l) / (R * R);
  return k > 0.55 ? R * 0.8 * max(1.0 - r2 * r2, 0.0) : 0.0;
}
float reefFloor(vec2 p) {
  float h = 0.35 * sin(p.x * 0.3 + sin(p.y * 0.2) * 1.5) + noise(p * 0.25) * 1.2 - 0.6;
  vec2 c;
  float b = reefCoral(p, c);
  return b > 0.0 ? max(h, h + b + (noise(p * 3.0) - 0.5) * 0.25 * b) : h;
}
/* the floor without the coral's small bumps: cheap enough for the march (shading still uses the bumps) */
float reefFloorMarch(vec2 p) {
  vec2 c;
  return 0.35 * sin(p.x * 0.3 + sin(p.y * 0.2) * 1.5) + noise(p * 0.25) * 1.2 - 0.6 + reefCoral(p, c);
}
/* caustics: bright where two drifting noise fields cross */
float reefCaustic(vec2 p) {
  float t = uTime * 0.6;
  float a = noise(p * 1.1 + vec2(t, t * 0.7));
  float b = noise(p * 1.3 + vec2(-t * 0.8, t * 0.5) + 4.0);
  float c = 1.0 - abs(a - b), c2 = c * c, c4 = c2 * c2;
  return c4 * c4 * c2; // ^10 by multiplying: pow() costs a log and an exp
}
vec3 reefWater(vec3 rd) {
  return mix(vec3(0.0, 0.2, 0.42), vec3(0.15, 0.78, 0.9), smoothstep(-0.6, 0.9, rd.y));
}
/* ray vs axis-aligned ellipsoid: distance (the normal is taken once, for the nearest) */
float reefEll(vec3 ro, vec3 rd, vec3 c, vec3 r) {
  vec3 o = (ro - c) / r, d = rd / r;
  float a = dot(d, d), b = dot(o, d), cc = dot(o, o) - 1.0, h = b * b - a * cc;
  if (h < 0.0) return 1e9;
  float t = (-b - sqrt(h)) / a;
  return t > 0.0 ? t : 1e9;
}
float reefSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : 1e9;
}

void main() {
  vec2 q = uv();
  float t = uTime;
  vec3 ro = vec3(sin(t * 0.07) * 3.0, 3.2 + sin(t * 0.23) * 0.4, t * 1.4);
  vec3 ta = ro + vec3(sin(t * 0.07 + 0.8) * 1.5, 0.6, 8.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.4));
  vec3 L = reefLight();
  // beat phase 0..1 recovered from the pulse's exp(-5 phase) decay
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous

  // --- floor (heightfield march) ---
  // the floor never rises above y 2.6: start the march there, and skip it for rays that climb above it
  float tF = 1e9, d = rd.y < 0.0 ? max(0.2, (ro.y - 2.6) / -rd.y) : (ro.y > 2.6 ? 99.0 : 0.2), dp = d, hp = 1.0;
  for (int i = 0; i < 16; i++) {
    if (d > 45.0) break;
    vec3 p = ro + rd * d;
    float h = p.y - reefFloorMarch(p.xz);
    if (h < 0.005 * d) { tF = dp + (d - dp) * hp / max(hp - h, 1e-4); break; } // interpolate: no contour bands
    dp = d; hp = h;
    d += max(0.1 + d * 0.015, h * 0.8); // coarser far away, where the haze hides it
  }
  if (tF > 1e8 && d < 45.0) tF = d; // ran out of steps grazing a dune: call it ground

  // --- fish: two schools crossing ahead ---
  float tFish = 1e9; vec3 fc = vec3(0.0), fr = vec3(1.0); vec3 fk = vec3(0.0); // nearest part: centre, radii, (school, dir / s, tail)
  // both schools swim inside one box ahead of the camera: rays that miss it skip the fish entirely
  vec3 bm = 1.0 / (rd + vec3(1e-5)), bo0 = ro - vec3(0.0, 4.25, ro.z + 12.5), bk = abs(bm) * vec3(14.0, 2.3, 4.2);
  vec3 bt1 = -bm * bo0 - bk, bt2 = -bm * bo0 + bk;
  bool fishBox = max(max(bt1.x, bt1.y), bt1.z) < min(min(bt2.x, bt2.y), bt2.z);
  for (int i = 0; i < 6; i++) {
    if (!fishBox) break;
    float fi = float(i);
    float school = i < 4 ? 0.0 : 1.0;
    float dir = school < 0.5 ? 1.0 : -1.0;
    float k = hash(vec2(fi, 2.0));
    vec3 c = vec3(0.0);
    c.x = dir * (mod(t * (1.2 + school * 0.5) + fi * 0.9 + k * 1.5, 26.0) - 13.0);
    c.y = 2.6 + school * 1.8 + k * 1.4 + sin(t * 1.3 + fi) * 0.25;
    c.z = ro.z + 9.0 + school * 4.0 + hash(vec2(fi, 5.0)) * 3.0;
    float s = school < 0.5 ? 0.85 : 1.05;
    // body and tail both fit in a sphere of radius 0.75 s + 0.11 round c: a ray that misses it skips both ellipsoids
    vec3 oc = ro - c;
    float bs = dot(oc, rd), rs = 0.75 * s + 0.11;
    if (bs * bs - dot(oc, oc) + rs * rs < 0.0) continue;
    vec3 rb = vec3(0.55, 0.32, 0.13) * s;
    float tb = reefEll(ro, rd, c, rb);
    vec3 tc = c - vec3(dir * 0.62 * s, 0.0, sin(t * 9.0 + fi) * 0.07), rt = vec3(0.12, 0.28, 0.035) * s;
    float tt = reefEll(ro, rd, tc, rt);
    if (tb < tFish) { tFish = tb; fc = c; fr = rb; fk = vec3(school, dir / s, 0.0); }
    if (tt < tFish) { tFish = tt; fc = tc; fr = rt; fk = vec3(school, dir / s, 1.0); }
  }
  vec3 nFish = normalize((ro + rd * tFish - fc) / (fr * fr));
  float lx = fk.z > 0.5 ? -1.0 : (ro.x + rd.x * tFish - fc.x) * fk.y;
  vec3 baseFish = fk.z > 0.5 ? (fk.x < 0.5 ? vec3(1.0, 0.5, 0.1) : vec3(1.0, 0.85, 0.1))
    : (fk.x < 0.5 ? mix(vec3(1.0, 0.45, 0.05), vec3(1.0), smoothstep(0.06, 0.02, abs(abs(lx) - 0.22))) : vec3(0.05, 0.3, 0.95));

  // --- bubbles: rising columns, plus a burst on every beat ---
  float tB = 1e9; vec3 cB = vec3(0.0); float rB = 1.0;
  float zc = floor(ro.z / 7.0);
  for (int c = 0; c < 3; c++) {
    vec2 cell = vec2(zc + float(c) + 1.0, 1.0);
    vec3 base = vec3((hash(cell) - 0.5) * 9.0, 0.0, cell.x * 7.0 + hash(cell + 2.0) * 3.0);
    vec2 oc = ro.xz - base.xz;
    if (abs(oc.x * rd.z - oc.y * rd.x) > 0.9 * length(rd.xz)) continue; // the ray passes wide of the column
    // 8 evenly spaced bubbles rise up each column: test only the 3 nearest the height where the ray passes it
    float yc = ro.y - rd.y * dot(oc, rd.xz) / dot(rd.xz, rd.xz);
    float kc = floor((yc / REEF_SURF - t * 0.09) * 8.0 + 0.5);
    for (int j = -1; j <= 1; j++) {
      float fj = mod(kc + float(j), 8.0);
      float y = fract(t * 0.09 + fj / 8.0) * REEF_SURF;
      float r = (0.14 + 0.16 * hash(cell * 3.0 + fj)) * (1.0 + 0.2 * uBass) * (0.7 + y / REEF_SURF * 0.6);
      vec3 bc = base + vec3(sin(y * 1.7 + fj) * 0.25, y, cos(y * 1.3 + fj) * 0.25);
      float tb = reefSphere(ro, rd, bc, r);
      if (tb < tB) { tB = tb; cB = bc; rB = r; }
    }
  }
  vec2 bseed = vec2(uBeat, 9.0);
  vec3 bo = vec3(ro.x + (hash(bseed) - 0.5) * 5.0, 0.6, ro.z + 6.0 + hash(bseed + 1.0) * 4.0);
  // the burst stays in a box round bo (x, z +-0.6, rising 5.5 ph, radius < 0.19): rays that miss it skip its 16 hashes
  vec3 bu1 = (bo - vec3(0.8, 0.2, 0.8) - ro) * bm, bu2 = (bo + vec3(0.8, 0.2 + ph * 5.5, 0.8) - ro) * bm;
  vec3 btn = min(bu1, bu2), btf = max(bu1, bu2);
  bool burst = uPulse >= 0.001 && max(max(btn.x, btn.y), btn.z) < min(min(btf.x, btf.y), btf.z);
  for (int j = 0; j < 4; j++) {
    if (!burst) break;
    float fj = float(j);
    vec2 hj = vec2(fj, uBeat);
    vec3 bc = bo + vec3((hash(hj) - 0.5) * 1.2, ph * (2.5 + hash(hj + 4.0) * 3.0), (hash(hj + 8.0) - 0.5) * 1.2);
    float r = 0.07 + 0.12 * hash(hj + 2.0) * (1.0 - 0.4 * ph);
    float tb = reefSphere(ro, rd, bc, r);
    if (tb < tB) { tB = tb; cB = bc; rB = r; }
  }

  // --- shade the nearest opaque thing ---
  float tO = min(tF, tFish);
  vec3 col;
  if (tFish < tF) {
    vec3 p = ro + rd * tFish;
    vec3 n = nFish;
    float dif = max(dot(n, L), 0.0);
    vec3 r = reflect(rd, n);
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
    vec3 alb = mix(baseFish, vec3(1.0), smoothstep(-0.1, -0.9, n.y) * 0.5); // pale belly
    if (lx > 0.32 && lx < 0.42 && n.y > 0.1 && n.y < 0.5) alb = vec3(0.02); // eye
    col = alb * (0.45 + 0.8 * dif) + pow(max(dot(r, L), 0.0), 30.0) * 1.5 + vec3(0.6, 1.0, 1.0) * fres * 0.7;
    col *= 0.85 + 0.4 * reefCaustic(p.xz * 0.8 + p.y * 0.3);
  } else if (tF < 1e8) {
    vec3 p = ro + rd * tF;
    float e = 0.08, h0 = reefFloor(p.xz); // forward differences: 3 floor samples, not 4
    vec3 n = normalize(vec3(h0 - reefFloor(p.xz + vec2(e, 0.0)), e, h0 - reefFloor(p.xz + vec2(0.0, e))));
    vec2 cell;
    float coral = reefCoral(p.xz, cell);
    vec3 sand = mix(vec3(0.85, 0.8, 0.62), vec3(1.0, 0.95, 0.8), noise(p.xz * 4.0));
    vec3 coralC = mix(vec3(1.0, 0.3, 0.5), vec3(1.0, 0.55, 0.12), hash(cell + 1.3));
    coralC = mix(coralC, vec3(0.65, 0.3, 1.0), step(0.75, hash(cell + 5.1)));
    coralC = mix(coralC, vec3(0.35, 0.95, 0.4), step(0.88, hash(cell + 9.4)));
    coralC *= 0.8 + 0.3 * noise(p.xz * 5.0 + p.y * 3.0);
    vec3 alb = mix(sand, coralC * 1.25, smoothstep(0.05, 0.25, coral));
    float dif = max(dot(n, L), 0.0);
    float cau = reefCaustic(p.xz * 0.9) * (0.7 + 0.8 * uBass);
    col = alb * (0.3 + 0.6 * dif) + vec3(0.6, 1.0, 1.0) * cau * 0.75 * dif;
    float cm = smoothstep(0.05, 0.25, coral);
    col += pow(max(dot(reflect(rd, n), L), 0.0), 30.0) * 0.6 * cm; // glossy coral
    col += vec3(0.4, 0.9, 1.0) * pow(1.0 - max(dot(-rd, n), 0.0), 3.0) * 0.35 * cm; // aqua rim
  } else if (rd.y > 0.0) {
    // the surface from below: Snell's window to the sky, total reflection outside it
    float ts = (REEF_SURF - ro.y) / rd.y;
    vec3 p = ro + rd * ts;
    vec2 w = p.xz * 0.5 + t * 0.4;
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.5, -1.0, (noise(w + 5.3) - 0.5) * 0.5));
    vec3 rf = refract(rd, n, 1.33);
    col = dot(rf, rf) > 0.0 ? clouds(p, rf, aeroSky(rf)) * 1.1 : reefWater(reflect(rd, n)) * 0.8;
    tO = ts;
  } else {
    col = reefWater(rd);
    tO = 45.0;
  }
  // underwater haze
  col = mix(col, reefWater(rd), 1.0 - exp(-tO * 0.045));

  // --- god rays: march a few samples through slanted shafts from the surface ---
  float acc = 0.0;
  float tMax = min(tO, 30.0);
  float jit = 0.5;
  float ea = exp(-0.02 * tMax), es = sqrt(ea); // exp(-0.06 sd) stepped per sample: one exp, not three
  for (int i = 0; i < 3; i++) { // 3 samples: each is a smooth layer of shafts, together they read as volume
    float sd = (float(i) + jit) / 3.0 * tMax;
    vec3 p = ro + rd * sd;
    vec2 ps = p.xz + L.xz / L.y * (REEF_SURF - p.y);
    float sh = noise(vec2(ps.x * 0.45 + ps.y * 0.15, ps.y * 0.12 + t * 0.15));
    acc += smoothstep(0.4, 0.95, sh) * es * (0.4 + p.y / REEF_SURF);
    es *= ea;
  }
  col += vec3(0.65, 0.95, 1.0) * acc / 3.0 * tMax * 0.075 * (0.3 + 0.75 * uBass);

  // --- glossy bubbles on top ---
  if (tB < tO) {
    vec3 p = ro + rd * tB;
    vec3 n = (p - cB) / rB;
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 2.5);
    vec3 r = reflect(rd, n);
    vec3 env = reefWater(r) * 1.4;
    float spec = pow(max(dot(r, L), 0.0), 60.0);
    float fog = exp(-tB * 0.06);
    vec3 bub = col * 0.8 + env * fres * 0.9 + vec3(1.0) * spec * 1.6 + vec3(0.8, 1.0, 1.0) * smoothstep(0.75, 1.0, -n.y) * 0.35;
    col = mix(col, bub, fog);
  }

  // surface brightness bloom toward the top
  float up = max(rd.y, 0.0);
  col += vec3(0.5, 0.9, 1.0) * up * up * 0.25; // steady: no beat on the light
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(col * (1.13379 + col * (-0.25481 + col * 0.12305)), 1.0); // pow(col, 0.95) within 0.6 / 255: no log and exp per channel
}
` };
