import type { Scene } from '../scene';

/**
 * Chrome Sun: a huge gold-chrome sphere hovers over a calm sea, glossy glass orbs (tinted, with the bright
 * top gloss and glowing base of glass buttons) orbit it on a tilted ring. The lens cycles: a skim just above
 * the water looking up at it, a high look straight down on the ring, and a long telephoto from far away.
 */
export const CHROME_SUN: Scene = { id: 'chromesun', name: 'Chrome Sun', glsl: `
const vec3 SN_C = vec3(0.0, 10.0, 0.0);
const float SN_R = 5.0;
const int SN_N = 7;
float snSw;
vec4 snOrb(int i) {
  float fi = float(i);
  float a = uTime * 0.16 + fi * 0.8976; // one speed, evenly spaced: they never touch
  vec3 p = vec3(cos(a), 0.0, sin(a)) * (10.5 + 0.8 * sin(fi * 2.1));
  p.yz = mat2(0.94, 0.34, -0.34, 0.94) * p.yz; // the ring is tilted
  float band = i < 2 ? uBass : (i < 5 ? uMid : uHigh);
  return vec4(SN_C + p + vec3(0.0, 0.5 * sin(uTime * 0.5 + fi), 0.0), 1.45 + 0.3 * sin(fi * 1.7) + band * 0.2);
}
float snSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0.001 ? t : 1e9;
}
/* nearest orb: t, and its index in id */
float snOrbs(vec3 ro, vec3 rd, out int id) {
  float best = 1e9;
  id = -1;
  for (int i = 0; i < SN_N; i++) {
    vec4 o = snOrb(i);
    float t = snSphere(ro, rd, o.xyz, o.w);
    if (t < best) { best = t; id = i; }
  }
  return best;
}
vec3 snSky(vec3 ro, vec3 rd) {
  vec3 col = clouds(ro, rd, aeroSky(rd));
  col += vec3(1.0, 0.8, 0.55) * pow(1.0 - abs(rd.y), 8.0) * 0.18; // warm haze on the horizon
  return min(col, vec3(1.7, 1.6, 1.4)); // the sun disc is often in the low shots: warm white under the shoulder, not a clipped slab
}
vec3 snSkyCheap(vec3 rd) {
  return aeroSky(rd) + vec3(1.0, 0.8, 0.55) * pow(1.0 - abs(rd.y), 8.0) * 0.18;
}
vec3 snSeaFar(vec3 rd) { return mix(vec3(0.08, 0.42, 0.58), vec3(0.75, 0.88, 0.96), pow(1.0 - abs(rd.y), 5.0)); }
vec3 snOrbTint(int i) { return hue2rgb(fract(uHue + float(i) * 0.14)); }
/* a glass orb: tinted body, sky in the rim, the soft gloss cap on top and the light gathered at its base */
vec3 snGlass(vec3 p, vec3 rd, vec4 o, int i, vec3 up) {
  vec3 n = (p - o.xyz) / o.w;
  vec3 tint = mix(snOrbTint(i), vec3(0.3, 0.8, 1.0), 0.25);
  vec3 r = reflect(rd, n);
  float fres = 0.08 + 0.92 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
  vec3 env = r.y > 0.0 ? snSkyCheap(r) : snSeaFar(r);
  vec3 col = tint * (0.25 + 0.25 * max(dot(n, sunDir()), 0.0));
  col += tint * smoothstep(-0.1, -0.9, dot(n, up)) * 0.75;              // light focused through the glass to its base
  col = mix(col, env, fres);
  col = mix(col, vec3(1.0), smoothstep(0.62, 0.8, dot(n, normalize(up - rd * 0.5))) * 0.55); // gloss cap
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(r, sunDir()), 0.0), 120.0) * 1.5;
  return col;
}
/* the gold chrome sphere: reflects the orbs, the sea and the sky */
vec3 snChrome(vec3 p, vec3 rd) {
  vec3 n = normalize(p - SN_C);
  vec3 r = reflect(rd, n);
  int id;
  float to = snOrbs(p + n * 0.01, r, id);
  vec3 env;
  if (to < 1e8) {
    vec4 o = snOrb(0);
    for (int i = 0; i < SN_N; i++) if (i == id) o = snOrb(i);
    env = mix(snOrbTint(id), vec3(1.0), 0.25) * 0.9;
    env *= 0.6 + 0.4 * dot(normalize(p + r * to - o.xyz), -r); // round, not flat discs
  } else if (r.y < 0.0) env = snSeaFar(r) * 0.9;
  else env = snSkyCheap(r);
  vec3 gold = vec3(1.0, 0.9, 0.74); // pale gold: a deeper tint turns the blue sky in it murky green
  float fres = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
  vec3 col = env * mix(gold, vec3(1.0), fres * 0.6) * 1.05 + vec3(1.0, 0.7, 0.35) * (0.08 + 0.25 * fres); // warm metal with a faint glow of its own
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(r, sunDir()), 0.0), 90.0) * 1.6;
  return col;
}
void main() {
  vec2 q = uv();
  snSw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  // three framings, eased one into the next (~150 s per cycle): low skim, god's eye, long telephoto
  float ph = mod(uTime / 50.0, 3.0);
  float k = smoothstep(0.7, 1.0, fract(ph));
  int seg = int(ph);
  vec4 F0 = vec4(31.0, 0.9, 1.05, 11.5), F1 = vec4(30.0, 42.0, 1.55, 3.0), F2 = vec4(105.0, 2.2, 4.2, 9.5);
  vec4 A = seg == 0 ? F0 : (seg == 1 ? F1 : F2);
  vec4 B = seg == 0 ? F1 : (seg == 1 ? F2 : F0);
  vec4 F = mix(A, B, k);
  float az = 2.6 + uTime * 0.035; // slow constant swing around the sphere
  vec3 ro = vec3(sin(az) * F.x, F.y, cos(az) * F.x);
  vec3 ta = vec3(0.0, F.w, 0.0);
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, F.z));
  vec3 up = cam * vec3(0.0, 1.0, 0.0);
  vec3 col;
  int id;
  float tO = snOrbs(ro, rd, id);
  float tS = snSphere(ro, rd, SN_C, SN_R);
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float tHit = min(min(tO, tS), tW);
  if (tHit > 1e8) col = snSky(ro, rd);
  else if (tHit == tS) col = snChrome(ro + rd * tS, rd);
  else if (tHit == tO) {
    vec4 o = snOrb(0);
    for (int i = 0; i < SN_N; i++) if (i == id) o = snOrb(i);
    col = snGlass(ro + rd * tO, rd, o, id, vec3(0.0, 1.0, 0.0));
  } else {
    // the sea: slow ripples (wider and livelier with the highs), mirror of the sphere, orbs and sky
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * 1.1 + vec2(uTime * 0.25, uTime * 0.11); // fine ripples: broad ones warp the mirrored sphere into a blob
    float amp = 0.035 * (1.0 + 0.6 * uHigh) * smoothstep(260.0, 30.0, tW);
    vec3 n = normalize(vec3((noise(w) - 0.5) * amp, 1.0, (noise(w * 1.3 + 5.7) - 0.5) * amp));
    vec3 r = reflect(rd, n);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    float ro2 = snOrbs(p, r, id);
    float rs = snSphere(p, r, SN_C, SN_R);
    vec3 refl;
    if (rs < ro2 && rs < 1e8) refl = snChrome(p + r * rs, r);
    else if (ro2 < 1e8) {
      vec4 o = snOrb(0);
      for (int i = 0; i < SN_N; i++) if (i == id) o = snOrb(i);
      refl = snGlass(p + r * ro2, r, o, id, vec3(0.0, 1.0, 0.0));
    } else refl = snSkyCheap(r);
    col = mix(vec3(0.02, 0.2, 0.33), refl, clamp(fres, 0.3, 0.85)); // the deep blue shows through even at grazing angles
    vec3 L = sunDir();
    col += vec3(1.0, 0.9, 0.7) * pow(max(dot(r, L), 0.0), 400.0) * 2.5; // sun glitter
    col = mix(col, vec3(0.75, 0.86, 0.95), 1.0 - exp(-tW * 0.006));
  }
  // the gold glow around the chrome sun (steady)
  vec3 oc = SN_C - ro;
  float along = max(dot(oc, rd), 0.0);
  float miss = length(oc - rd * along);
  if (tHit > along) col += vec3(1.0, 0.8, 0.5) * 0.2 * exp(-max(miss - SN_R, 0.0) * 0.35) * step(SN_R, miss);
  col *= 1.0 + snSw * 0.025;
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; }
  gl_FragColor = vec4(pow(col, vec3(0.95)), 1.0);
}
` };
