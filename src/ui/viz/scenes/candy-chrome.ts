import type { Scene } from '../scene';

/** Candy Chrome: iridescent chrome blobs bounce and squash on a glossy pastel checker floor; the camera eases from a worm's-eye to a god's-eye view */
export const CANDY_CHROME: Scene = { id: 'candychrome', name: 'Candy Chrome', glsl: `
/* candy studio: hot pink low, lilac, cyan high, a white horizon band and two soft star-shaped softboxes */
vec3 ccEnv(vec3 r) {
  vec3 col = mix(vec3(1.0, 0.42, 0.76), vec3(0.74, 0.64, 1.0), smoothstep(-0.3, 0.2, r.y));
  col = mix(col, vec3(0.38, 0.86, 1.0), smoothstep(0.15, 0.85, r.y));
  col += vec3(0.5) * smoothstep(0.09, 0.0, abs(r.y - 0.03));
  const vec3 A = vec3(0.4963, 0.7444, 0.4467), AX = vec3(-0.669, 0.0, 0.7433), AY = vec3(-0.5533, 0.6677, -0.498);
  const vec3 B = vec3(-0.7018, 0.4511, -0.5514), BX = vec3(0.6178, 0.0, -0.7863), BY = vec3(0.3547, 0.8925, 0.2787);
  vec2 sa = abs(vec2(dot(r, AX), dot(r, AY))), sb = abs(vec2(dot(r, BX), dot(r, BY)));
  // 4-point star softboxes, arms ending within 0.5 of the centre
  col += vec3(1.0) * step(0.0, dot(r, A)) * smoothstep(0.02, 0.0, sa.x * sa.y + 0.0025 * (sa.x + sa.y) - 0.0015) * smoothstep(0.5, 0.2, sa.x + sa.y);
  col += vec3(1.0, 0.92, 0.98) * 0.8 * step(0.0, dot(r, B)) * smoothstep(0.02, 0.0, sb.x * sb.y + 0.0025 * (sb.x + sb.y) - 0.0012) * smoothstep(0.42, 0.15, sb.x + sb.y);
  return col;
}
/* blob i: centre (xyz) and radius (w); squash in the second output */
vec4 ccB0, ccB1, ccB2, ccB3, ccB4; // the blobs, computed once per pixel (named, not an array: SwiftShader indexes arrays slowly)
vec3 ccS0, ccS1, ccS2, ccS3, ccS4;
vec4 ccBlob(int i, out vec3 sq) {
  float fi = float(i);
  float t = uTime;
  float a = fi * 1.2566 + t * 0.09;
  float rad = i == 0 ? 0.95 : 0.5 + 0.12 * fi;
  vec2 xz = i == 0 ? vec2(0.0) : vec2(cos(a), sin(a)) * (2.0 + 0.25 * fi);
  float b = abs(sin(t * (1.7 + 0.13 * fi) + fi * 2.1)); // the bounce, at a fixed rate per blob
  float s = 0.28 * (1.0 - smoothstep(0.0, 0.3, b)); // squash at the floor
  sq = vec3(1.0 + s * 0.6, 1.0 - s, 1.0 + s * 0.6);
  float hop = b * (1.1 + 0.25 * uBass) * (1.0 - 0.3 * float(i == 0));
  return vec4(xz.x, rad * sq.y + hop, xz.y, rad);
}
/* ray vs squashed sphere: hit distance (or 1e9), normal */
float ccHit(vec3 ro, vec3 rd, vec4 c, vec3 sq, out vec3 n) {
  vec3 s = sq * c.w;
  vec3 o = (ro - c.xyz) / s, d = rd / s;
  float A = dot(d, d), B = dot(o, d), C = dot(o, o) - 1.0;
  float h = B * B - A * C;
  n = vec3(0.0, 1.0, 0.0);
  if (h < 0.0) return 1e9;
  float t = (-B - sqrt(h)) / A;
  if (t < 0.0) return 1e9;
  n = normalize((o + d * t) / s);
  return t;
}
/* the nearest blob along a ray: distance, normal, blob index (as float) */
void ccTry(vec3 ro, vec3 rd, vec4 c, vec3 sq, float i, inout float best, inout vec3 n, inout float id) {
  vec3 nn;
  float t = ccHit(ro, rd, c, sq, nn);
  if (t < best) { best = t; n = nn; id = i; }
}
float ccTrace(vec3 ro, vec3 rd, out vec3 n, out float id) {
  float best = 1e9;
  id = -1.0;
  n = vec3(0.0, 1.0, 0.0);
  ccTry(ro, rd, ccB0, ccS0, 0.0, best, n, id);
  ccTry(ro, rd, ccB1, ccS1, 1.0, best, n, id);
  ccTry(ro, rd, ccB2, ccS2, 2.0, best, n, id);
  ccTry(ro, rd, ccB3, ccS3, 3.0, best, n, id);
  ccTry(ro, rd, ccB4, ccS4, 4.0, best, n, id);
  return best;
}
/* soft contact shade under one blob */
float ccShade(vec2 p, vec4 c, vec3 sq) {
  float d = length(p - c.xz) / (c.w * sq.x);
  float hgt = c.y - c.w * sq.y;
  return 1.0 - 0.45 * smoothstep(1.3 + hgt * 0.8, 0.2, d) / (1.0 + hgt * 1.5);
}
/* glossy pastel checker, anti-aliased by footprint, with soft contact shade under each blob */
vec3 ccFloor(vec3 p, float foot) {
  float k = 1.0 / max(foot * 1.5, 0.02);
  float ch = clamp(sin(p.x * 1.5708) * sin(p.z * 1.5708) * k, -1.0, 1.0);
  vec3 col = mix(vec3(1.0, 0.72, 0.88), vec3(0.97, 0.95, 1.0), 0.5 + 0.5 * ch);
  float sh = ccShade(p.xz, ccB0, ccS0) * ccShade(p.xz, ccB1, ccS1) * ccShade(p.xz, ccB2, ccS2) * ccShade(p.xz, ccB3, ccS3) * ccShade(p.xz, ccB4, ccS4);
  return col * sh;
}
/* chrome: env or floor in the reflection, a thin-film tint that shifts with the view angle */
vec3 ccChrome(vec3 p, vec3 rd, vec3 n, float id) {
  vec3 r = reflect(rd, n);
  float tf = r.y < 0.0 ? -p.y / r.y : 1e9;
  vec3 env = tf > 30.0 ? ccEnv(r) : mix(ccFloor(p + r * tf, 0.05), ccEnv(vec3(r.x, 0.03, r.z)), smoothstep(8.0, 30.0, tf));
  float vn = max(dot(-rd, n), 0.0);
  vec3 film = 0.5 + 0.5 * cos(6.2832 * (vn * 1.2 + id * 0.17 + uHue * 0.3 + vec3(0.0, 0.33, 0.67)));
  vec3 col = env * mix(vec3(0.95), film * 0.6 + 0.55, 0.55);
  return col + vec3(1.0) * pow(1.0 - vn, 4.0) * 0.25;
}
/* 4-point sparkle stars in hashed screen cells, twinkling at a fixed rate */
float ccSparkle(vec2 g, float seed) {
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash(id + seed);
  if (h > 0.1 + 0.1 * uHigh) return 0.0;
  vec2 d = abs(f - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.5);
  float tw = 0.5 + 0.5 * sin(uTime * (1.5 + 2.0 * h) + h * 60.0);
  return (exp(-length(d) * 30.0) + exp(-d.x * 70.0 - d.y * 9.0) + exp(-d.y * 70.0 - d.x * 9.0)) * tw;
}
void main() {
  vec2 q = uv();
  float t = uTime;
  // framing, 96 s cycle: worm's-eye wide angle at the floor, easing to a high telephoto god's-eye view
  float hi = smoothstep(-0.45, 0.45, sin(t * 6.2832 / 96.0));
  float az = t * 0.07;
  float el = mix(0.1, 1.15, hi);
  float dist = mix(5.2, 11.0, hi);
  float lens = mix(0.8, 1.9, hi); // the dolly zoom keeps the blobs about the same size
  vec3 ta = vec3(0.0, mix(1.3, 0.5, hi), 0.0);
  vec3 ro = ta + dist * vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  ro.y = max(ro.y, 0.35);
  vec3 rd = normalize(lookAt(ro, ta) * vec3(q, lens));
  float sw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0)); // a smooth swell, half a beat wide
  ccB0 = ccBlob(0, ccS0); ccB1 = ccBlob(1, ccS1); ccB2 = ccBlob(2, ccS2); ccB3 = ccBlob(3, ccS3); ccB4 = ccBlob(4, ccS4);

  vec3 n;
  float id;
  float tb = ccTrace(ro, rd, n, id);
  float tf = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec3 col;
  if (tb < tf) {
    col = ccChrome(ro + rd * tb, rd, n, id);
  } else if (tf < 1e8) {
    vec3 p = ro + rd * tf;
    float foot = tf / (uRes.y * lens * max(-rd.y, 0.05));
    vec3 base = ccFloor(p, foot);
    vec3 r = vec3(rd.x, -rd.y, rd.z);
    vec3 rn;
    float rid;
    float trb = ccTrace(p, r, rn, rid);
    vec3 refl = trb < 1e8 ? ccChrome(p + r * trb, r, rn, rid) : ccEnv(r);
    float fres = 0.18 + 0.6 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    col = mix(base, refl, fres);
    col = mix(col, ccEnv(vec3(rd.x, 0.02, rd.z)), smoothstep(14.0, 40.0, tf)); // haze to the horizon band
  } else {
    col = ccEnv(rd);
  }
  vec2 sg = q * 6.0 + vec2(0.0, t * 0.05);
  col += vec3(1.0, 0.96, 1.0) * clamp(ccSparkle(sg, 2.0), 0.0, 1.0) * 0.6;
  col *= 1.0 + 0.03 * sw;
  col *= 1.0 - 0.2 * dot(q, q); // vignette
  float m = max(max(col.r, col.g), col.b);
  if (m > 0.85) col *= (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m; // roll off highlights, keep the hue
  gl_FragColor = vec4(col, 1.0);
}
` };
