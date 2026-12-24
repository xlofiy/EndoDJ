import type { Scene } from '../scene';
/** Harmony Glass: Win7-style cerulean light streaks swirling round a soft glow, with floating glossy glass panels */
export const HARMONY_GLASS: Scene = { id: 'harmony', name: 'Harmony Glass', glsl: `
mat2 hgRot(vec2 k) { return mat2(k.x, -k.y, k.y, k.x); }
/* (cos a, sin a) -> (cos(a + b), sin(a + b)) given k = (cos b, sin b): steps an angle with no trig */
vec2 hgTurn(vec2 v, vec2 k) { return vec2(v.x * k.x - v.y * k.y, v.x * k.y + v.y * k.x); }
/* streak i is the loop (cos s * r, sin(2s + i) * 0.45, sin s * r * zs), r = r0 + 0.35 sin(2s + i), turned by three tilts */
vec3 hgTilt(vec3 p, mat2 m1, mat2 m2, mat2 m3) {
  p.yz = m1 * p.yz;
  p.xy = m2 * p.xy;
  p.xz = m3 * p.xz;
  return p;
}
/* soft blue room, brighter towards the light in the middle */
vec3 hgBack(vec3 rd) {
  vec3 col = mix(vec3(0.03, 0.17, 0.45), vec3(0.12, 0.42, 0.78), smoothstep(-0.6, 0.6, rd.y));
  col += vec3(0.3, 0.6, 0.9) * pow(max(rd.y, 0.0), 3.0) * 0.4;
  return col;
}
void main() {
  vec2 q = uv();
  float t = uTime;
  float a = t * 0.07;
  vec3 ro = vec3(sin(a) * 7.5, 1.2 + sin(t * 0.11) * 0.8, -cos(a) * 7.5);
  mat3 cam = lookAt(ro, vec3(0.0, 0.0, 0.0));
  const float FL = 1.6;
  vec3 rd = cam * normalize(vec3(q, FL));
  mat3 icam = transpose3(cam);
  vec3 oc = icam * ro;
  // the centre glow
  vec3 cc = icam * -ro;
  vec2 cq = cc.xy / cc.z * FL;
  float cd = length(q - cq);
  vec3 col = mix(hgBack(rd), vec3(0.03, 0.12, 0.32), smoothstep(0.3, 1.2, length(q))); // vignette
  col += vec3(0.55, 0.85, 1.0) * (0.35 / (1.0 + cd * cd * 30.0) + 0.5 * exp(-cd * cd * 600.0)); // steady: no beat or bass on a light
  // soft rays fanning out from the glow, turning slowly
  vec2 cv = q - cq;
  float ang = atan(cv.y, cv.x);
  float fan = 0.5 + 0.5 * sin(ang * 7.0 + t * 0.05) * sin(ang * 3.0 - t * 0.03);
  col += vec3(0.35, 0.65, 1.0) * fan * fan * 0.16 / (1.0 + cd * 3.0) * smoothstep(0.02, 0.2, cd);
  // bokeh: out-of-focus glass beads drifting at different depths
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    vec2 bp = vec2(fract(fk * 0.618 + t * (0.004 + 0.002 * fk)) * 2.2 - 1.1, fract(fk * 0.382 + 0.2) - 0.5 + 0.06 * sin(t * 0.13 + fk));
    float br = 0.04 + 0.07 * fract(fk * 0.73);
    float dd = length(q - bp);
    col += vec3(0.45, 0.8, 1.0) * smoothstep(br, br - 0.01, dd) * (0.05 + 0.06 * smoothstep(br * 0.6, br, dd)) * (0.8 + 0.4 * uHigh);
  }
  // light streaks: 3D curves projected to the screen; banded ribbons with a soft halo
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  float bar = (uBeat + ph) * 0.25;                     // a continuous beat clock: no jump on the beat
  float sweep = (floor(bar) + smoothstep(0.0, 0.6, fract(bar))) * 1.3; // each bar sweeps the streaks onward
  float spin = t * 0.15 + uBass * 0.15 + uLevel * 0.1; // small nudges: the streak angles multiply spin by their index, so a kick jumped the outer ones
  // every per-streak angle is linear in the streak index: step (cos, sin) pairs by rotation instead of calling trig
  float b0 = sweep * 0.8 + t * 0.12, g0 = sweep * 0.1 + 1.9;
  vec2 kA = vec2(0.87758, 0.47943), kB = vec2(0.92106, -0.38942), kC = vec2(cos(spin * 0.6), sin(spin * 0.6));
  vec2 kC1 = vec2(cos(spin * 0.15), sin(spin * 0.15));
  vec2 kS = vec2(cos(b0), sin(b0)), kS1 = vec2(cos(g0), sin(g0));
  vec2 kS2 = hgTurn(kS, kS), kS21 = hgTurn(hgTurn(kS1, kS1), vec2(0.5403, 0.84147)); // angle 2 s0 + i
  vec2 kR = vec2(1.0, 0.0), kZ = vec2(1.0, 0.0), kT = vec2(1.0, 0.0); // sin(1.7 i), sin(i), sin(2.1 i)
  for (int i = 0; i < 3; i++) { // 3 streaks: the scene's cost is per streak
    float fi = float(i);
    if (i > 0) {
      kA = hgTurn(kA, vec2(0.82534, 0.56464)); kB = hgTurn(kB, vec2(0.4536, 0.89121)); kC = hgTurn(kC, kC1);
      kS = hgTurn(kS, kS1); kS2 = hgTurn(kS2, kS21);
      kR = hgTurn(kR, vec2(-0.12884, 0.99166)); kZ = hgTurn(kZ, vec2(0.5403, 0.84147));
      kT = hgTurn(kT, vec2(-0.50485, 0.86321));
    }
    const float len = 3.4; // one length for all: the segment turns below are then constants
    mat2 m1 = hgRot(kA), m2 = hgRot(kB), m3 = hgRot(kC);
    // the tilts and the camera folded into one matrix; the sines stepped by rotation: no trig inside the loop
    mat3 M = icam * mat3(hgTilt(vec3(1.0, 0.0, 0.0), m1, m2, m3), hgTilt(vec3(0.0, 1.0, 0.0), m1, m2, m3), hgTilt(vec3(0.0, 0.0, 1.0), m1, m2, m3));
    float r0 = 2.2 + 0.7 * kR.y, zs = 0.75 + 0.2 * kZ.y;
    // coarse pass: 3 segments find roughly where the streak passes nearest this pixel
    float ds = len / 3.0;
    vec2 cs = kS, c2 = kS2;
    vec2 k1 = vec2(0.423643, 0.905829), k2 = hgTurn(k1, k1); // (cos, sin) of len / 3
    mat2 R1 = mat2(k1.x, k1.y, -k1.y, k1.x), R2 = mat2(k2.x, k2.y, -k2.y, k2.x);
    float rr = r0 + 0.35 * c2.y;
    vec3 pa = M * vec3(cs.x * rr, c2.y * 0.45, cs.y * rr * zs) - oc;
    vec2 a2 = pa.xy / pa.z * FL;
    float best = 10.0, bs = 0.0, bzc = 1.0; // not 1e9: mix() would cancel d away
    for (int j = 1; j <= 3; j++) {
      cs = R1 * cs; c2 = R2 * c2;
      rr = r0 + 0.35 * c2.y;
      vec3 pb = M * vec3(cs.x * rr, c2.y * 0.45, cs.y * rr * zs) - oc;
      vec2 b2 = pb.xy / pb.z * FL;
      vec2 ab = b2 - a2, ap = q - a2;
      float h = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float d = length(ap - ab * h);
      float k = step(d, best) * step(0.5, min(pa.z, pb.z)); // branchless keep-the-nearest
      best = mix(best, d, k); bs = mix(bs, float(j) - 1.0 + h, k); bzc = mix(bzc, mix(pa.z, pb.z, h), k);
      a2 = b2; pa = pb;
    }
    // past the widest ribbon's halo (plus the coarse polyline's sag): this streak adds nothing here
    if (best > 3.4 / max(bzc, 3.0) + 0.03) continue;
    // fine pass: 4 segments (1/10 of the streak each) over the 1.2 coarse segments round that point
    float f0 = clamp(bs - 0.6, 0.0, 1.8) * ds;
    ds *= 0.3;
    vec2 kf = vec2(cos(f0), sin(f0));
    cs = hgTurn(kS, kf); c2 = hgTurn(kS2, hgTurn(kf, kf));
    k1 = vec2(0.942755, 0.333487); k2 = hgTurn(k1, k1); // (cos, sin) of 0.3 len / 3
    R1 = mat2(k1.x, k1.y, -k1.y, k1.x); R2 = mat2(k2.x, k2.y, -k2.y, k2.x);
    rr = r0 + 0.35 * c2.y;
    pa = M * vec3(cs.x * rr, c2.y * 0.45, cs.y * rr * zs) - oc;
    a2 = pa.xy / pa.z * FL;
    best = 10.0; bs = 0.0;
    float bz = 1.0;
    vec4 bab = vec4(1.0, 0.0, 0.0, 0.0);
    for (int j = 1; j <= 4; j++) {
      cs = R1 * cs; c2 = R2 * c2;
      rr = r0 + 0.35 * c2.y;
      vec3 pb = M * vec3(cs.x * rr, c2.y * 0.45, cs.y * rr * zs) - oc;
      vec2 b2 = pb.xy / pb.z * FL;
      vec2 ab = b2 - a2, ap = q - a2;
      float h = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float d = length(ap - ab * h);
      float k = step(d, best) * step(0.5, min(pa.z, pb.z));
      best = mix(best, d, k); bs = mix(bs, float(j) - 1.0 + h, k); bz = mix(bz, mix(pa.z, pb.z, h), k); bab = mix(bab, vec4(ab, ap), k);
      a2 = b2; pa = pb;
    }
    bs = (f0 + bs * ds) / len;
    float bsd = (bab.x * bab.w - bab.y * bab.z) / max(length(bab.xy), 1e-6);
    float w = (0.3 + 0.22 * sin(bs * 5.0 + fi + t * 0.5) ) / max(bz, 3.0) * FL; // ribbons twist as they go
    float u = sign(bsd) * best / max(w, 1e-4); // the true distance, signed by the side of the ribbon
    float ends = smoothstep(0.0, 0.25, bs) * smoothstep(1.0, 0.6, bs);
    float sa = 0.5 + 0.5 * cos(u * 22.0 + fi), sb = 0.5 + 0.5 * cos(u * 9.0 - fi);
    sa *= sa; sb *= sb; sb *= sb; // powers by multiplying: pow() is costly on weak GPUs
    float strands = 0.25 + 0.5 * sa * sa * sa + 0.5 * sb * sb;
    float body = smoothstep(1.0, 0.7, abs(u)) * strands;
    float core = exp(-best * best / (w * w) * 60.0) * 0.8 + smoothstep(0.9, 1.0, abs(u)) * smoothstep(1.1, 1.0, abs(u)) * 0.6; // bright centre line and rims
    vec3 tint = mix(vec3(0.31, 0.64, 0.88), vec3(0.66, 0.85, 0.94), 0.5 + 0.5 * kT.y);
    if (i == 2) tint = vec3(0.35, 0.85, 0.75); // one aqua streak
    float bright = ends * (0.95 + 0.3 * uBass) * clamp(7.0 / bz, 0.4, 1.4);
    col += tint * (body * 0.45 + core * 0.55) * bright + vec3(0.3, 0.6, 1.0) * exp(-best / w * 1.2) * 0.2 * bright;
  }
  // floating glass panels catching highlights
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec3 c = vec3(sin(fk * 2.4 + t * 0.05) * 3.2, sin(fk * 1.3 + t * 0.2) * 0.9, cos(fk * 2.4 + t * 0.05) * 3.2);
    vec3 n = normalize(vec3(sin(fk * 3.1 + t * 0.15), 0.3 * sin(fk + t * 0.1), cos(fk * 3.1 + t * 0.15)));
    float dn = dot(rd, n);
    float tp = dot(c - ro, n) / dn;
    if (tp <= 0.0) continue;
    vec3 p = ro + rd * tp - c;
    vec3 ux = normalize(cross(vec3(0.0, 1.0, 0.0), n)), uy = cross(n, ux);
    vec2 l = vec2(dot(p, ux), dot(p, uy));
    vec2 hs = vec2(0.9, 0.6) * (1.0 + 0.04 * (0.5 + 0.5 * cos(6.2832 * ph))); // a smooth breath that peaks on the beat
    vec2 e = abs(l) - hs + 0.15;
    float sd = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.15;
    if (sd > 0.0) continue;
    vec3 nn = dn < 0.0 ? n : -n;
    float fres = pow(1.0 - abs(dn), 3.0);
    vec3 r = reflect(rd, nn);
    vec3 lp = -(ro + rd * tp); // towards the centre light
    float spec = pow(max(dot(r, normalize(lp)), 0.0), 40.0);
    float sheen = smoothstep(0.05, 0.0, abs(l.x * 0.5 + l.y - 0.35 + 0.3 * sin(t * 0.3 + fk)) - 0.08); // diagonal glass sheen
    float top = smoothstep(-0.1, hs.y, l.y);
    vec3 glass = hgBack(r) * 0.7 + vec3(0.7, 0.9, 1.0) * (top * 0.3 + sheen * 0.5 + spec * 1.5);
    float edge = smoothstep(-0.04, 0.0, sd);
    col = mix(col * vec3(0.8, 0.92, 1.0), glass, 0.18 + 0.5 * fres) + vec3(0.75, 0.92, 1.0) * edge * 0.5;
  }
  col = 1.0 - exp(-col * 1.55);
  gl_FragColor = vec4(col, 1.0);
}
` };
