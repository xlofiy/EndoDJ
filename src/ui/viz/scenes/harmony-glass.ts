import type { Scene } from '../scene';
/** Harmony Glass: Win7-style cerulean light streaks swirling round a soft glow, with floating glossy glass panels */
export const HARMONY_GLASS: Scene = { id: 'harmony', name: 'Harmony Glass', glsl: `
mat2 hgRot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
/* a point on streak i at parameter s: tilted loops round the centre, spinning with the bass */
vec3 hgCurve(float i, float s, mat2 m1, mat2 m2, mat2 m3) {
  float r = 2.2 + 0.7 * sin(i * 1.7) + 0.35 * sin(s * 2.0 + i);
  vec3 p = vec3(cos(s) * r, sin(s * 2.0 + i) * 0.45, sin(s) * r * (0.75 + 0.2 * sin(i)));
  p.yz = m1 * p.yz;
  p.xy = m2 * p.xy;
  p.xz = m3 * p.xz;
  return p;
}
/* soft blue room, brighter towards the light in the middle */
vec3 hgBack(vec3 rd) {
  vec3 col = mix(vec3(0.04, 0.2, 0.48), vec3(0.11, 0.37, 0.69), smoothstep(-0.6, 0.6, rd.y));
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
  // the centre glow
  vec3 cc = icam * -ro;
  vec2 cq = cc.xy / cc.z * FL;
  float cd = length(q - cq);
  vec3 col = mix(hgBack(rd), vec3(0.06, 0.2, 0.45), smoothstep(0.4, 1.2, length(q))); // vignette
  col += vec3(0.55, 0.85, 1.0) * (0.25 / (1.0 + cd * cd * 40.0) + 0.5 * exp(-cd * cd * 600.0)) * (0.8 + 0.8 * uBass + 0.3 * uPulse);
  // light streaks: 3D curves projected to the screen; banded ribbons with a soft halo
  float bar = uBeat * 0.25;
  float sweep = (floor(bar) + smoothstep(0.0, 0.6, fract(bar))) * 1.3; // each bar sweeps the streaks onward
  float spin = t * 0.15 + uBass * 0.6 + uLevel * 0.3;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float s0 = sweep * (0.8 + 0.1 * fi) + fi * 1.9 + t * 0.12;
    float len = 3.4 + 0.6 * sin(fi * 2.3);
    mat2 m1 = hgRot(0.5 + fi * 0.6), m2 = hgRot(fi * 1.1 - 0.4), m3 = hgRot(spin * (0.6 + 0.15 * fi));
    vec3 pa = icam * (hgCurve(fi, s0, m1, m2, m3) - ro);
    vec2 a2 = pa.xy / pa.z * FL;
    float best = 1e9, bs = 0.0, bz = 1.0, bsd = 0.0;
    for (int j = 1; j <= 26; j++) {
      float s = s0 + len * float(j) / 26.0;
      vec3 pb = icam * (hgCurve(fi, s, m1, m2, m3) - ro);
      vec2 b2 = pb.xy / pb.z * FL;
      vec2 ab = b2 - a2, ap = q - a2;
      float h = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float d = length(ap - ab * h);
      if (d < best && min(pa.z, pb.z) > 0.5) { best = d; bs = (float(j) - 1.0 + h) / 26.0; bz = mix(pa.z, pb.z, h); bsd = (ab.x * ap.y - ab.y * ap.x) / max(length(ab), 1e-6); }
      a2 = b2; pa = pb;
    }
    float w = (0.3 + 0.22 * sin(bs * 5.0 + fi + t * 0.5) ) / max(bz, 3.0) * FL; // ribbons twist as they go
    float u = sign(bsd) * best / max(w, 1e-4); // the true distance, signed by the side of the ribbon
    float ends = smoothstep(0.0, 0.25, bs) * smoothstep(1.0, 0.6, bs);
    float strands = 0.25 + 0.5 * pow(0.5 + 0.5 * cos(u * 22.0 + fi), 6.0) + 0.5 * pow(0.5 + 0.5 * cos(u * 9.0 - fi), 8.0);
    float body = smoothstep(1.0, 0.7, abs(u)) * strands;
    float core = exp(-best * best / (w * w) * 60.0) * 0.8 + smoothstep(0.9, 1.0, abs(u)) * smoothstep(1.1, 1.0, abs(u)) * 0.6; // bright centre line and rims
    vec3 tint = mix(vec3(0.31, 0.64, 0.88), vec3(0.66, 0.85, 0.94), 0.5 + 0.5 * sin(fi * 2.1));
    if (i == 3) tint = vec3(0.35, 0.85, 0.75); // one aqua streak
    float bright = ends * (0.7 + 0.4 * uBass + 0.3 * uPulse) * clamp(7.0 / bz, 0.4, 1.4);
    col += tint * (body * 0.45 + core * 0.55) * bright + vec3(0.3, 0.6, 1.0) * exp(-best / w * 1.5) * 0.12 * bright;
  }
  // floating glass panels catching highlights
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    vec3 c = vec3(sin(fk * 2.4 + t * 0.05) * 3.2, sin(fk * 1.3 + t * 0.2) * 0.9, cos(fk * 2.4 + t * 0.05) * 3.2);
    vec3 n = normalize(vec3(sin(fk * 3.1 + t * 0.15), 0.3 * sin(fk + t * 0.1), cos(fk * 3.1 + t * 0.15)));
    float dn = dot(rd, n);
    float tp = dot(c - ro, n) / dn;
    if (tp <= 0.0) continue;
    vec3 p = ro + rd * tp - c;
    vec3 ux = normalize(cross(vec3(0.0, 1.0, 0.0), n)), uy = cross(n, ux);
    vec2 l = vec2(dot(p, ux), dot(p, uy));
    vec2 hs = vec2(0.9, 0.6) * (1.0 + 0.08 * uPulse);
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
  col = 1.0 - exp(-col * 1.3);
  gl_FragColor = vec4(col, 1.0);
}
` };
