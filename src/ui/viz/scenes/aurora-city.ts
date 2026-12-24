import type { Scene } from '../scene';

/**
 * Aurora City: dusk over a lagoon city of glass towers. Green and violet aurora curtains ripple across
 * a peach-to-indigo sky, warm windows come on, the still water mirrors everything. The camera flies up a
 * wide canal: skimming the water, tilting up between the towers to the aurora, and gliding high above
 * the rooftops.
 */
export const AURORA_CITY: Scene = { id: 'auroracity', name: 'Aurora City', glsl: `
const float AC_CELL = 12.0;
const vec3 AC_DUSK = vec3(0.55, 0.06, 0.83); // the sun, just under the horizon (normalised)
/* tower in a cell: half width x, height, half width z, hash (0: empty) */
vec4 acTower(vec2 cell) {
  float h = hash(cell + 0.71);
  float cx = (cell.x + 0.5) * AC_CELL;
  if (abs(cx) < 14.0 || h < 0.22) return vec4(0.0); // the canal
  float far = smoothstep(14.0, 60.0, abs(cx));
  float height = 10.0 + pow(hash(cell + 3.3), 1.6) * (28.0 + 30.0 * far);
  return vec4(2.6 + 2.2 * hash(cell + 9.1), height, 2.6 + 2.2 * hash(cell + 4.4), h);
}
float acBox(vec3 ro, vec3 inv, vec3 c, vec3 h, inout vec3 n) {
  vec3 t1 = (c - h - ro) * inv, t2 = (c + h - ro) * inv;
  vec3 tn = min(t1, t2), tf = max(t1, t2);
  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
  if (a > b || a < 0.0) return 1e9;
  n = -sign(inv) * step(tn.yzx, tn) * step(tn.zxy, tn);
  return a;
}
/* walk the grid along the ray: one box test per cell crossed */
float acTrace(vec3 ro, vec3 rd, float tmax, int maxIt, out vec3 n, out vec2 cell) {
  n = vec3(0.0, 1.0, 0.0);
  cell = vec2(0.0);
  vec3 inv = 1.0 / (rd + vec3(1e-6));
  float t = 0.0;
  if (ro.y > 70.0) { if (rd.y >= 0.0) return 1e9; t = (70.0 - ro.y) / rd.y; } // from above: start at the roofs
  for (int i = 0; i < 40; i++) {
    if (t > tmax || i >= maxIt) break;
    vec3 p = ro + rd * (t + 0.01);
    if (rd.y > 0.0 && p.y > 70.0) break;
    vec2 cl = floor(p.xz / AC_CELL);
    vec4 tw = acTower(cl);
    if (tw.w > 0.0) {
      vec3 cc = vec3((cl.x + 0.5) * AC_CELL, tw.y * 0.5, (cl.y + 0.5) * AC_CELL);
      float th = acBox(ro, inv, cc, vec3(tw.x, tw.y * 0.5, tw.z), n);
      if (th < tmax) { cell = cl; return th; }
    }
    vec2 ex = (step(0.0, rd.xz) * AC_CELL - (p.xz - cl * AC_CELL)) * inv.xz;
    t += min(ex.x, ex.y) + 0.01;
  }
  return 1e9;
}
/* dusk sky: peach horizon, violet band, indigo zenith, a few stars */
vec3 acDusk(vec3 rd) {
  float y = max(rd.y, 0.0);
  vec3 col = mix(vec3(1.0, 0.62, 0.42), vec3(0.55, 0.32, 0.62), smoothstep(0.0, 0.18, y));
  col = mix(col, vec3(0.04, 0.07, 0.24), smoothstep(0.12, 0.7, y));
  float s = max(dot(rd, AC_DUSK), 0.0);
  col += vec3(1.0, 0.5, 0.25) * pow(s, 6.0) * 0.45 * (1.0 - smoothstep(0.0, 0.3, y)); // afterglow where the sun set
  return col;
}
/* the aurora: vertical curtains along wavy lines across the sky, sampled on stacked layers (the same line on
   every layer, so the layers read as one hanging sheet: green at the foot, violet at the top) */
vec3 acAurora(vec3 rd, int layers) {
  if (rd.y < 0.03) return vec3(0.0);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= layers) break;
    float fi = float(i) / float(layers);
    float hj = (float(i) + hash(gl_FragCoord.xy * 0.37)) / float(layers); // dithered layer height: no banding between layers
    vec2 p = rd.xz * ((100.0 + hj * 90.0) / rd.y) * 0.01; // at infinity: drifts, never passes by
    float g = p.y * 0.3 + 0.9 * noise(vec2(p.x * 0.35 + uTime * 0.012, 1.7)) + 0.3 * noise(vec2(p.x * 1.3 - uTime * 0.02, 4.2));
    float d = abs(fract(g) - 0.5);
    float sheet = exp(-d * d * 400.0) + 0.25 * exp(-d * d * 40.0); // a bright fold and its glow
    float rays = 0.55 + 0.45 * noise(vec2(p.x * 9.0 + g * 3.0, uTime * 0.05));
    acc += mix(vec3(0.15, 1.0, 0.5), vec3(0.75, 0.3, 1.0), fi * fi) * sheet * rays * (1.0 - fi * 0.6);
  }
  return acc * (2.0 / float(layers)) * smoothstep(0.12, 0.4, rd.y); // low in the sky the folds alias into stripes
}
vec3 acSky(vec3 ro, vec3 rd, int layers) {
  vec3 col = acDusk(rd);
  vec2 sp = floor(rd.xz / (rd.y + 0.3) * 160.0);
  col += vec3(0.9, 0.95, 1.0) * step(0.997, hash(sp)) * smoothstep(0.3, 0.7, rd.y) * 0.8;
  return col + acAurora(rd, layers) * (0.9 + 0.25 * uMid);
}
/* glass towers: dusk sky and aurora in the glass, a grid of mullions, warm windows on (fixed, never flashing) */
vec3 acGlass(vec3 ro, vec3 p, vec3 rd, vec3 n, vec2 cell, bool full) {
  if (n.y > 0.5) return vec3(0.1, 0.12, 0.22) + vec3(0.3, 0.9, 1.0) * 0.06; // roofs
  vec2 g = abs(n.x) > 0.5 ? vec2(p.z, p.y) : vec2(p.x, p.y);
  vec2 w = floor(g * vec2(1.1, 0.7));
  float mull = max(step(0.82, fract(g.x * 1.1)), step(0.75, fract(g.y * 0.7)));
  vec3 r = reflect(rd, n);
  float fres = 0.3 + 0.7 * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
  vec3 refl = r.y > 0.0 ? acSky(p, r, full ? 3 : 2) : vec3(0.08, 0.08, 0.2);
  vec3 tint = mix(vec3(0.05, 0.16, 0.3), vec3(0.12, 0.25, 0.32), hash(cell + 2.2));
  vec3 col = mix(tint, refl * 0.9, fres);
  float lit = step(0.84, hash(w + cell * 13.1)) * (1.0 - mull);
  col += mix(vec3(1.0, 0.7, 0.38), vec3(1.0, 0.88, 0.6), hash(w + 7.7)) * lit * 0.55 * smoothstep(1.0, 4.0, p.y);
  col = mix(col, vec3(0.2, 0.24, 0.38), mull * 0.6);
  col += vec3(1.0, 0.6, 0.4) * pow(max(dot(n, AC_DUSK), 0.0), 2.0) * 0.12; // warm afterglow on the west faces
  return col;
}
void main() {
  vec2 q = uv();
  float sw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  // framings (height, pitch, focal, sway), eased one into the next (~150 s cycle)
  float ph = mod(uTime / 50.0, 3.0);
  float k = smoothstep(0.65, 1.0, fract(ph));
  int seg = int(ph);
  vec4 F0 = vec4(1.3, 0.1, 1.15, 1.0), F1 = vec4(3.0, 0.72, 0.9, 0.4), F2 = vec4(84.0, -0.32, 1.7, 0.0);
  vec4 A = seg == 0 ? F0 : (seg == 1 ? F1 : F2);
  vec4 B = seg == 0 ? F1 : (seg == 1 ? F2 : F0);
  vec4 F = mix(A, B, k);
  float z = uTime * 5.0;
  vec3 ro = vec3(3.5 * sin(uTime * 0.07) * F.w, F.x, z);
  vec3 fwd = vec3(0.15 * sin(uTime * 0.05), sin(F.y), cos(F.y)); // pitch F.y (lookAt needs it short of straight up)
  mat3 cam = lookAt(ro, ro + fwd);
  vec3 rd = cam * normalize(vec3(q, F.z));
  vec3 col;
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec3 n;
  vec2 cell;
  float tT = acTrace(ro, rd, min(tW, 400.0), 40, n, cell);
  float tHit = min(tT, tW);
  if (tT < tW) col = acGlass(ro, ro + rd * tT, rd, n, cell, true);
  else if (tW < 1e8) {
    // the lagoon: slow ripples, the towers and the sky mirrored
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * vec2(0.25, 0.12) + vec2(0.0, uTime * 0.1);
    float amp = 0.03 * (1.0 + 0.8 * uBass) * smoothstep(300.0, 40.0, tW);
    vec3 wn = normalize(vec3((noise(w) - 0.5) * amp, 1.0, (noise(w * 1.4 + 3.1) - 0.5) * amp * 2.0));
    vec3 r = reflect(rd, wn);
    vec3 rn;
    vec2 rc;
    float tr = acTrace(p, r, 300.0, 18, rn, rc);
    vec3 refl = tr < 1e8 ? acGlass(p, p + r * tr, r, rn, rc, false) : acSky(p, r, 3);
    float fres = 0.3 + 0.7 * pow(1.0 - max(dot(-rd, wn), 0.0), 4.0);
    col = mix(vec3(0.02, 0.05, 0.12), refl, fres);
  } else col = acSky(ro, rd, 6);
  // dusk haze: far towers fade into the horizon
  if (tHit < 1e8) col = mix(col, acDusk(normalize(vec3(rd.x, 0.02, rd.z))), smoothstep(80.0, 420.0, tHit));
  col *= 1.0 + sw * 0.025;
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; }
  gl_FragColor = vec4(col, 1.0);
}
` };
