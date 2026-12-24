import type { Scene } from '../scene';
/** Green Core: a clear glass orb with a lime plasma core, wrapped by three glossy lime blades turning on white-cyan bokeh */
export const GREEN_CORE: Scene = { id: 'core', name: 'Green Core', glsl: `
vec3 gcLight() { return normalize(vec3(-0.5, 0.7, -0.5)); }
/* bright white-cyan bokeh field, a function of direction only (so it flips correctly through the orb); soft widens the discs */
vec3 gcBg(vec3 d, float soft) {
  vec3 col = mix(vec3(0.42, 0.78, 0.85), vec3(0.86, 0.97, 0.97), smoothstep(-0.8, 0.7, d.y + d.x * 0.3));
  vec2 b = vec2(atan(d.x, abs(d.z)) * 2.0 + uTime * 0.015, d.y * 2.4); // mirrored behind: no seam where atan wraps
  for (int l = 0; l < 2; l++) {
    float sc = l == 0 ? 1.6 : 2.9;
    vec2 g = b * sc + float(l) * 4.3;
    vec2 id = floor(g), f = fract(g) - 0.5;
    float h = hash(id + float(l) * 17.0);
    float r = 0.3 + 0.14 * h;
    vec2 o = (vec2(hash(id + 1.7), hash(id + 6.1)) - 0.5) * (0.9 - 2.0 * r);
    float dd = length(f - o);
    float tw = 0.9 + 0.1 * uMid + uHigh * 0.25 * sin(uTime * 4.0 + h * 30.0);
    float disc = smoothstep(r, r * (0.45 - 0.3 * soft), dd) * step(0.3, h);
    col = mix(col, vec3(0.96, 1.0, 0.98), disc * tw * (l == 0 ? 0.9 : 0.55) * (1.0 - 0.4 * soft));
  }
  return col;
}
/* blade frames: each blade turns about its own tilted axis */
mat3 gcRot(vec3 a, float ang) {
  a = normalize(a);
  float s = sin(ang), c = cos(ang), k = 1.0 - c;
  return mat3(a.x * a.x * k + c, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s,
              a.x * a.y * k - a.z * s, a.y * a.y * k + c, a.z * a.y * k + a.x * s,
              a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, a.z * a.z * k + c);
}
/* blade mask on its shell: a band between two latitudes, over a partial arc; x = coverage, y = edge closeness */
vec2 gcMask(vec3 pl, float r, float i) {
  vec3 u = pl / r;
  float lat = u.y;
  float lon = atan(u.z, u.x);
  float lo = -0.62 + 0.42 * i, hi = lo + 0.28; // stacked bands: low, middle, high
  float arc = 1.25 + 0.2 * i; // half-arc, radians
  float e1 = min(lat - lo, hi - lat);               // distance into the band
  float e2 = (arc - abs(lon)) * sqrt(max(1.0 - lat * lat, 0.0)); // distance from the arc ends
  float e = min(e1, e2);
  return vec2(smoothstep(-0.006, 0.006, e), smoothstep(0.05, 0.0, e));
}
vec3 gcBladeShade(vec3 p, vec3 n, vec3 rd, float edge, bool outer) {
  vec3 L = gcLight();
  vec3 r = reflect(rd, n);
  float dif = max(dot(n, L), 0.0);
  vec3 base = outer ? mix(vec3(0.32, 0.66, 0.25), vec3(0.5, 0.85, 0.3), dif) : vec3(0.25, 0.39, 0.23);
  float fres = 0.06 + 0.94 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
  vec3 col = base * (0.55 + 0.6 * dif);
  col = mix(col, gcBg(r, 1.0) * vec3(0.85, 1.0, 0.8), fres * 0.7);
  col += vec3(0.85, 1.0, 0.7) * (pow(max(dot(r, L), 0.0), 40.0) * 1.2 + pow(max(dot(r, L), 0.0), 6.0) * 0.15);
  col = mix(col, vec3(0.71, 0.95, 0.48), edge * 0.6); // bevelled edge (steady: a light that pulses with the beat looks wrong)
  return col;
}
/* plasma: a soft lime core and six wandering filaments from the centre to the glass */
vec3 gcFil(int i) {
  float fi = float(i);
  float a = fi * 2.39996 + uTime * 0.08 + 0.3 * uMid; // never uTime * (band): a band jump would leap by uTime * delta
  float z = 1.0 - (fi + 0.5) / 3.0;
  float s = sqrt(max(1.0 - z * z, 0.0));
  return vec3(cos(a) * s, z, sin(a) * s);
}
/* plasma glow summed along the chord p + r1 * s, s in (0, tx), filament by filament: 6 samples only over the
   stretch of the chord within 0.4 of the filament's axis (the wobble stays within 0.18; farther adds < 1%) */
float gcPlasma(vec3 p, vec3 r1, float tx) {
  float g = 0.0;
  float crack = floor(uTime * 10.0);
  for (int i = 0; i < 6; i++) {
    vec3 d = gcFil(i);
    // closest approach of the chord line to the axis line, and how long the chord stays near it
    float b = dot(r1, d), de = dot(r1, p), e = dot(d, p), k = max(1.0 - b * b, 1e-4);
    float sc = (b * e - de) / k;
    vec3 off = p + r1 * sc - d * (e + b * sc);
    float hw = sqrt(max(0.16 - dot(off, off), 0.0) / k);
    float s0 = max(sc - hw, 0.0), s1 = min(sc + hw, tx);
    if (s1 <= s0) continue;
    vec3 e1 = normalize(cross(d, vec3(0.3, 1.0, 0.2))), e2 = cross(d, e1);
    float fi = float(i), dt = (s1 - s0) / 6.0, acc = 0.0;
    for (int s = 0; s < 6; s++) {
      vec3 ps = p + r1 * (s0 + dt * (float(s) + 0.5));
      float r = clamp(dot(ps, d), 0.0, 1.0);
      float w = sin(r * 7.0 + uTime * 1.7 + fi * 1.3) + 0.4 * sin(r * 19.0 + crack * 1.7 + fi);
      float v = cos(r * 5.0 - uTime * 1.3 + fi * 2.1) + 0.4 * cos(r * 23.0 - crack * 2.3 + fi);
      vec3 dv = ps - d * r - (e1 * w + e2 * v) * 0.09 * r;
      acc += 0.0005 / (dot(dv, dv) + 0.0002);
    }
    g += acc * dt;
  }
  return g;
}
vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  vec2 q = uv();
  float t = uTime;
  // camera: half-orbit (yaw +-35 deg, 30 s each way) at a fixed 2.9 from the centre; blades reach at most 1.32
  float yaw = 0.61 * sin(t * 0.105);
  float pitch = 0.18 * sin(t * 0.071);
  vec3 ro = 2.9 * vec3(sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch));
  mat3 cam = lookAt(ro, vec3(0.0));
  vec3 rd = cam * normalize(vec3(q, 1.05));

  vec3 col = gcBg(rd, 0.0);
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  float swell = 0.04 * clamp(uBass, 0.0, 1.0) + 0.015 * (0.5 + 0.5 * cos(6.2832 * ph)); // a smooth breath that peaks on the beat
  float spin = t * 0.2 + 0.15 * uMid; // a constant rate, the mids only nudge it (see gcFil)
  // axes within 7.4 deg of vertical (band poles within 15 deg), so the bands stack like armour rings and never cross into an X
  float pr = t * 0.09;
  mat3 m0 = gcRot(vec3(sin(pr) * 0.13, 1.0, cos(pr) * 0.13), spin + 0.5);
  mat3 m1 = gcRot(vec3(sin(pr * 1.3 + 2.1) * 0.13, 1.0, cos(pr * 1.3 + 2.1) * 0.13), -spin * 0.8 + 2.0);
  mat3 m2 = gcRot(vec3(sin(pr * 0.8 + 4.2) * 0.13, 1.0, cos(pr * 0.8 + 4.2) * 0.13), spin * 0.65 + 4.1);
  float b = dot(ro, rd), c0 = dot(ro, ro);
  // the orb (r 1)
  float ho = b * b - c0 + 1.0;
  bool hitOrb = ho > 0.0;
  // back faces of the blades (inner sides, far half): only where the orb does not cover them
  if (!hitOrb) {
    for (int k = 2; k >= 0; k--) {
      float fk = float(k);
      float R = 1.16 + 0.05 * fk + swell;
      float h = b * b - c0 + R * R;
      if (h <= 0.0) continue;
      vec3 p = ro + rd * (-b + sqrt(h));
      vec3 pl = k == 0 ? m0 * p : (k == 1 ? m1 * p : m2 * p);
      vec2 mk = gcMask(pl, R, fk);
      if (mk.x > 0.0) col = mix(col, gcBladeShade(p, -p / R, rd, mk.y, false), mk.x);
    }
  } else {
    float sq = sqrt(ho);
    vec3 p = ro + rd * (-b - sq);
    vec3 n = p;
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    vec3 r1 = refract(rd, n, 0.69);
    float tx = -2.0 * dot(p, r1); // chord to the far side of the unit sphere
    vec3 p2 = p + r1 * tx;
    vec3 r2 = refract(r1, -p2, 1.45);
    if (dot(r2, r2) < 0.5) r2 = reflect(r1, -p2);
    vec3 glass = gcBg(r2, 1.0) * vec3(0.8, 0.96, 1.0);
    // plasma along the chord: 16 fixed steps
    float fil = gcPlasma(p, r1, tx), core = 0.0;
    float dt = tx / 16.0;
    for (int s = 0; s < 16; s++) {
      vec3 ps = p + r1 * (dt * (float(s) + 0.5));
      float rr = dot(ps, ps);
      core += (1.25 * exp(-rr * 9.0) + 0.04 / (rr * 9.0 + 0.05)) * dt;
    }
    fil *= 2.4;
    vec3 plasma = vec3(0.49, 1.0, 0.23) * (core + fil) + vec3(0.94, 1.0, 0.88) * (core * core * 0.2 + fil * fil * 0.3);
    plasma /= 1.0 + 0.7 * max(plasma.g - 0.65, 0.0); // a shoulder on the core only: glows wide, never a flat 255 blob
    col = glass * (0.72 - 0.3 * min(core, 1.0)) + plasma;
    // filaments strike the glass: steady white where they touch
    float strike = 0.0;
    for (int i = 0; i < 6; i++) strike += smoothstep(0.985, 0.999, dot(n, gcFil(i)));
    col += vec3(0.9, 1.0, 0.85) * strike * 0.4;
    vec3 rf = reflect(rd, n);
    col = mix(col, gcBg(rf, 0.5), fres * 0.85);
    col += vec3(1.0) * pow(max(dot(rf, gcLight()), 0.0), 200.0) * 1.3;
    col = mix(col, vec3(0.09, 0.44, 0.5), smoothstep(0.45, 0.95, 1.0 - dot(-rd, n)) * 0.35); // tinted glass edge
  }
  // front faces of the blades (outer sides): innermost first, outermost last
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float R = 1.16 + 0.05 * fk + swell;
    float h = b * b - c0 + R * R;
    if (h <= 0.0) continue;
    vec3 p = ro + rd * (-b - sqrt(h));
    vec3 pl = k == 0 ? m0 * p : (k == 1 ? m1 * p : m2 * p);
    vec2 mk = gcMask(pl, R, fk);
    if (mk.x > 0.0) col = mix(col, gcBladeShade(p, p / R, rd, mk.y, true), mk.x);
  }
  col *= 1.0 - 0.2 * dot(q, q);
  gl_FragColor = vec4(cfRoll(col), 1.0);
}
` };
