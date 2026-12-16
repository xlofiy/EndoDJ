import type { Scene } from '../scene';
/** Dewdrop: an extreme close-up of a water drop hanging from a leaf tip, refracting soft green bokeh; it wobbles on the beat */
export const DEWDROP: Scene = { id: 'dewdrop', name: 'Dewdrop', glsl: `
/* the leaf: a plane through the tip (origin) facing the camera arc; DD_A runs from the tip up the blade, DD_W across */
const vec3 DD_N = vec3(0.3522, 0.5535, -0.7547);
const vec3 DD_A = vec3(-0.6986, 0.6921, 0.1815);
vec3 ddW() { return cross(DD_N, DD_A); }
vec3 ddLight() { return normalize(vec3(-0.55, 0.75, -0.4)); }
float ddClock() {
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  return (uBeat == 0.0 && uPulse < 0.001) ? uTime * 2.0 : uBeat + ph;
}
/* out-of-focus garden: a green gradient, a big blurred blade on the right, soft bokeh discs; direction only, no horizon */
vec3 ddBg(vec3 d) {
  vec2 b = vec2(atan(d.x, abs(d.z)), d.y); // mirrored behind: no seam where atan wraps
  vec3 col = mix(vec3(0.14, 0.39, 0.18), vec3(0.42, 0.63, 0.28), smoothstep(0.6, -0.7, b.x - b.y * 0.8));
  col = mix(col, vec3(0.75, 0.84, 0.5), smoothstep(-0.2, -1.0, b.x - b.y * 0.9) * 0.6); // bright top left
  float blade = b.x * 0.8 + b.y * 0.6 - 0.35 + 0.08 * sin(b.y * 3.0 + uTime * 0.05);
  col = mix(col, vec3(0.1, 0.33, 0.15), smoothstep(-0.12, 0.25, blade) * smoothstep(0.9, 0.45, blade) * 0.75);
  float drift = uTime * 0.01 + uMid * 0.05;
  float focus = 0.5 + 0.5 * sin(uTime * 0.07); // slow focus pull: discs swell and soften
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    vec2 c = vec2(hash(vec2(fi, 1.3)) * 2.6 - 1.3 + sin(drift + fi) * 0.08, hash(vec2(fi, 7.9)) * 1.6 - 0.7 + cos(drift * 0.8 + fi * 2.0) * 0.05);
    float r = (0.07 + 0.1 * hash(vec2(fi, 3.3))) * (0.85 + 0.35 * focus);
    float dd = length(b - c);
    float disc = smoothstep(r, r * (0.75 - 0.25 * focus), dd) * (0.75 + 0.25 * smoothstep(r * 0.5, r, dd));
    vec3 bc = mix(vec3(0.65, 0.78, 0.35), vec3(0.89, 0.92, 0.78), hash(vec2(fi, 5.1)));
    col = mix(col, bc, disc * (0.45 + 0.3 * uMid) * (1.0 - 0.25 * focus));
  }
  return col;
}
/* the leaf hit: rgb and coverage (soft, wider out of the focal plane); t out */
vec4 ddLeaf(vec3 ro, vec3 rd, out float tl) {
  tl = 1e9;
  float dn = dot(rd, DD_N);
  if (abs(dn) < 1e-4) return vec4(0.0);
  float t = -dot(ro, DD_N) / dn;
  if (t <= 0.0) return vec4(0.0);
  vec3 p = ro + rd * t;
  float s = dot(p, DD_A), w = dot(p, ddW());
  if (s < -0.2) return vec4(0.0);
  float serr = 1.0 + 0.07 * (fract(s * 2.2) - 0.5) * smoothstep(0.2, 1.0, s); // serrated edge
  float hw = 1.7 * (1.0 - exp(-max(s, 0.0) * 0.8)) * serr;
  float blur = 0.03 + 0.06 * s; // further up the blade, further out of focus
  float cov = smoothstep(blur, -blur, abs(w) - hw) * smoothstep(-0.05, 0.03, s);
  if (cov <= 0.0) return vec4(0.0);
  tl = t;
  float sharp = exp(-s * 0.6);
  // cupped blade: the normal tilts across the width; midrib and veins as small bumps
  vec3 n = normalize(DD_N - ddW() * w * 0.35 - DD_A * 0.15);
  float rib = smoothstep(0.06, 0.0, abs(w)) * sharp;
  float vein = smoothstep(0.08, 0.0, abs(fract(s * 1.6 - abs(w) * 1.1) - 0.5) - 0.42) * sharp * smoothstep(0.03, 0.2, abs(w));
  vec3 base = mix(vec3(0.2, 0.55, 0.3), vec3(0.3, 0.6, 0.33), smoothstep(-1.0, 1.0, w));
  base = mix(base, vec3(0.55, 0.78, 0.5), vein * 0.45 + rib * 0.7);
  vec3 L = ddLight();
  vec3 r = reflect(rd, n);
  float dif = max(dot(n, L), 0.0);
  vec3 col = base * (0.6 + 0.8 * dif) + vec3(0.85, 0.95, 0.8) * pow(max(dot(r, L), 0.0), 10.0) * 0.35;
  col = mix(col, ddBg(r) * 0.9, 0.12);
  // dew beads on the blade: one per cell, each a tiny lens with a glint that twinkles with the highs
  vec2 g = vec2(s, w) * 7.0;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash(id);
  if (h < 0.55 && abs(w) < hw - 0.08) {
    vec2 o = (vec2(hash(id + 2.1), hash(id + 4.7)) - 0.5) * 0.4;
    float br = 0.12 + 0.14 * hash(id + 8.3);
    vec2 e = (f - o) / br;
    float e2 = dot(e, e);
    if (e2 < 1.0) {
      vec3 bn = normalize(ddW() * e.y + DD_A * e.x + DD_N * sqrt(1.0 - e2));
      vec3 br2 = reflect(rd, bn);
      vec3 bead = mix(base * 0.6, ddBg(br2), 0.6) + vec3(0.1, 0.18, 0.1) * (1.0 - e2);
      float tw = 0.5 + 0.5 * sin(uTime * (0.8 + h * 1.5) + h * 40.0); // a slow, soft twinkle (no strobe)
      bead += vec3(1.0) * pow(max(dot(br2, L), 0.0), 60.0) * (0.6 + (0.5 + 0.4 * uHigh) * tw);
      col = mix(col, bead, sharp * smoothstep(1.0, 0.75, e2));
    }
  }
  return vec4(col, cov);
}
/* ray vs axis-aligned ellipsoid at c with radii rr: near and far t (far < 0 when missed) */
vec2 ddEll(vec3 ro, vec3 rd, vec3 c, vec3 rr) {
  vec3 o = (ro - c) / rr, d = rd / rr;
  float a = dot(d, d), b = dot(o, d), cc = dot(o, o) - 1.0;
  float h = b * b - a * cc;
  if (h < 0.0) return vec2(1e9, -1.0);
  h = sqrt(h);
  return vec2((-b - h) / a, (-b + h) / a);
}
/* what a ray sees past the drop: the leaf over the bokeh */
vec3 ddScene(vec3 ro, vec3 rd) {
  float tl;
  vec4 lf = ddLeaf(ro, rd, tl);
  return mix(ddBg(rd), lf.rgb, lf.a);
}
void main() {
  vec2 q = uv();
  float bt = ddClock();
  float x = fract(bt);
  // the drop hangs from the tip; bass makes it heavy, each beat sets off a damped squash
  float wob = 0.07 * sin(x * 15.70796) * exp(-x * 5.0) * (0.5 + 0.5 * clamp(uBass, 0.0, 1.0)); // zero at x 0 and x 1
  float ry = 0.8 * (1.0 + 0.18 * clamp(uBass, 0.0, 1.0)) * (1.0 + wob);
  vec3 rr = vec3(0.76 * (1.0 - wob * 0.5), ry, 0.76 * (1.0 - wob * 0.5));
  vec3 dc = vec3(0.0, -ry * 0.86, 0.0); // the tip dips into the drop
  // camera: half-orbit (yaw +-35 deg) round the drop at 3.2..4.0 units (the drop is at most 1.0 tall);
  // it stays on the lit side of the leaf plane (dot with DD_N > 0.75 everywhere on the arc)
  float t = uTime;
  float yaw = 0.61 * sin(t * 0.105);
  float dist = 3.6 + 0.4 * sin(t * 0.043);
  vec3 piv = vec3(0.0, -0.8, 0.0);
  vec3 ro = piv + vec3(sin(yaw) * dist, 0.25 + 0.2 * sin(t * 0.06), -cos(yaw) * dist);
  vec3 ta = piv + vec3(-0.6, 0.35, 0.0) * mat3(cos(yaw), 0.0, sin(yaw), 0.0, 1.0, 0.0, -sin(yaw), 0.0, cos(yaw));
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, 1.0));

  vec2 hd = ddEll(ro, rd, dc, rr);
  float tl;
  vec4 lf = ddLeaf(ro, rd, tl);
  vec3 col = mix(ddBg(rd), lf.rgb, lf.a);
  if (hd.y > 0.0 && hd.x < tl) {
    vec3 p = ro + rd * hd.x;
    vec3 n = normalize((p - dc) / (rr * rr));
    vec3 L = ddLight();
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    // refract in, cross the drop, refract out (inverted world inside)
    vec3 r1 = refract(rd, n, 0.75);
    vec2 h2 = ddEll(p, r1, dc, rr);
    vec3 p2 = p + r1 * max(h2.y, 0.0);
    vec3 n2 = normalize((p2 - dc) / (rr * rr));
    vec3 r2 = refract(r1, -n2, 1.333);
    vec3 inside = dot(r2, r2) < 0.5 ? ddBg(reflect(r1, -n2)) * 0.7 : ddScene(p2, r2);
    inside = clamp((inside - 0.35) * 1.6 + 0.5, 0.0, 1.2); // a drop is a strong lens: more contrast
    inside = mix(inside, vec3(dot(inside, vec3(0.3, 0.55, 0.15))) * vec3(0.92, 1.0, 0.97), 0.35); // clear water, less green
    inside *= 0.55 + 0.45 * smoothstep(0.35, 0.05, fres); // dark band inside the rim
    vec3 rf = reflect(rd, n);
    vec3 drop = mix(inside, ddScene(p, rf), fres);
    drop = mix(drop, vec3(0.68, 0.8, 0.76), smoothstep(0.55, 1.0, fres) * 0.5); // pale rim
    // one sharp window highlight, and a small soft one
    float sp = dot(rf, L);
    float sp2 = max(sp, 0.0); sp2 *= sp2; sp2 *= sp2; float sp8 = sp2 * sp2; sp8 *= sp8; // ^32 by multiplying
    drop += vec3(1.0) * smoothstep(0.985, 0.992, sp) * 1.4 + vec3(0.9, 1.0, 0.9) * sp8 * 0.28;
    drop += vec3(0.55, 0.95, 0.9) * smoothstep(0.7, 1.0, fres) * 0.12; // an aqua glow hugging the rim
    // caustic crescent at the bottom, away from the light (steady: it is focused light)
    float cr = smoothstep(0.55, 0.9, dot(n, normalize(vec3(-L.x * 0.4, -1.0, -L.z * 0.4)))) * smoothstep(0.85, 0.35, fres);
    drop += vec3(0.85, 1.0, 0.7) * cr * 0.5;
    col = drop;
  }
  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.25); // gentle contrast
  col *= 1.0 - 0.3 * dot(q, q);
  col *= 1.0 + 0.02 * (0.5 - 0.5 * cos(6.2832 * x)); // a slow swell, half a beat wide
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(col, 1.0);
}
` };
