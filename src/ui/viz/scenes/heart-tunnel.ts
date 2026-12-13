import type { Scene } from '../scene';

/** Heart Tunnel: fly through a winding tunnel of candy-chrome heart rings; every 72 s the camera steps out for a side-on look */
export const HEART_TUNNEL: Scene = { id: 'hearttunnel', name: 'Heart Tunnel', glsl: `
const float HT_S = 2.4; // ring spacing along z
const float HT_W = 0.13; // tube half width
/* heart, cusp down, about 1.1 tall around the origin (after iq's exact heart) */
float htHeart(vec2 p) {
  p.x = abs(p.x);
  p.y += 0.55;
  if (p.y + p.x > 1.0) return length(p - vec2(0.25, 0.75)) - 0.35355;
  vec2 a = p - vec2(0.0, 1.0), b = p - 0.5 * max(p.x + p.y, 0.0);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}
vec2 htPath(float z) { return vec2(sin(z * 0.045) * 2.0 + sin(z * 0.11) * 0.5, cos(z * 0.037) * 1.1); }
vec2 htRot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
/* complex product: rotates p by the unit vector b */
vec2 htMul(vec2 p, vec2 b) { return vec2(p.x * b.x - p.y * b.y, p.x * b.y + p.y * b.x); }
/* candy studio seen in the chrome: hot pink below, lilac middle, cyan above, one white softbox band */
vec3 htEnv(vec3 r) {
  vec3 col = mix(vec3(1.0, 0.36, 0.72), vec3(0.72, 0.62, 1.0), smoothstep(-0.6, 0.1, r.y));
  col = mix(col, vec3(0.45, 0.92, 1.0), smoothstep(0.0, 0.7, r.y));
  col += vec3(0.9) * smoothstep(0.12, 0.0, abs(r.y - 0.42 - 0.15 * r.x));
  return col;
}
/* the end of the tunnel: a pastel glow in the flight direction, pink to cyan outward */
vec3 htBack(vec3 rd, vec3 fw) {
  float k = max(dot(rd, fw), 0.0);
  vec3 col = mix(vec3(0.33, 0.62, 0.95), vec3(0.98, 0.42, 0.78), smoothstep(0.55, 0.92, k));
  return mix(col, vec3(1.0, 0.9, 0.97), smoothstep(0.93, 1.0, k) * 0.85);
}
/* 4-point sparkle stars in hashed cells, twinkling at a fixed rate */
float htSparkle(vec2 g, float seed) {
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash(id + seed);
  if (h > 0.18 + 0.12 * uHigh) return 0.0;
  vec2 d = f - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.5;
  float tw = 0.5 + 0.5 * sin(uTime * (1.5 + 2.0 * h) + h * 60.0);
  d = abs(d);
  return (exp(-length(d) * 28.0) + exp(-d.x * 70.0 - d.y * 9.0) + exp(-d.y * 70.0 - d.x * 9.0)) * tw;
}
void main() {
  vec2 q = uv();
  float t = uTime;
  float z0 = t * 2.6; // constant flight speed
  // framing: inside the tunnel, easing every 72 s to a view from beside it (a receding row of hearts)
  float side = smoothstep(-0.4, 0.4, sin(t * 6.2832 / 72.0 - 1.2));
  vec3 ro = vec3(htPath(z0), z0);
  vec3 ta = vec3(htPath(z0 + 7.0), z0 + 7.0);
  ro += vec3(5.2, 1.4, -2.0) * side;
  ta += vec3(0.0, 0.0, 6.0) * side;
  mat3 cam = lookAt(ro, ta);
  float roll = 0.3 * sin(t * 0.11) * (1.0 - side);
  float lens = mix(1.05 + 0.2 * sin(t * 0.07), 1.6, side); // wide inside, longer outside
  vec3 rd = normalize(cam * vec3(htRot(q, roll), lens));
  vec3 fw = normalize(vec3(htPath(z0 + 20.0) - htPath(z0), 20.0));

  float sw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0)); // a smooth swell, half a beat wide
  vec3 bg = htBack(rd, fw);
  vec2 sg = rd.xy / max(rd.z, 0.2);
  bg += vec3(1.0, 0.95, 1.0) * clamp(htSparkle(sg * 7.0, 1.0) + 0.6 * htSparkle(sg * 13.0 + 5.0, 9.0), 0.0, 1.0) * 0.75;

  // the rings: one plane per ring, front to back, soft edges accumulated with coverage.
  // Per-ring sines (path, turn, size) advance by complex multiplication: no trig inside the loop.
  vec3 acc = vec3(0.0);
  float A = 0.0;
  float id = floor(ro.z / HT_S) + 1.0;
  float z = id * HT_S;
  vec2 e1 = vec2(cos(z * 0.045), sin(z * 0.045)), e2 = vec2(cos(z * 0.11), sin(z * 0.11)), e3 = vec2(cos(z * 0.037), sin(z * 0.037));
  vec2 er = vec2(cos(id * 0.35), sin(id * 0.35)), es = vec2(cos(id * 0.9), sin(id * 0.9));
  const vec2 S1 = vec2(0.99417, 0.10779), S2 = vec2(0.96535, 0.26094), S3 = vec2(0.99606, 0.08868); // HT_S * 0.045, 0.11, 0.037
  const vec2 SR = vec2(0.93937, 0.34290), SS = vec2(0.62161, 0.78333); // 0.35, 0.9 per ring
  float iz = 1.0 / rd.z;
  float pix = 1.6 / (uRes.y * lens * max(abs(rd.z), 0.2));
  for (int i = 0; i < 10; i++) {
    float tp = (z - ro.z) * iz;
    float sc = 1.75 + 0.25 * es.y + 0.04 * uBass + 0.03 * sw;
    vec2 c = vec2(e1.y * 2.0 + e2.y * 0.5, e3.x * 1.1); // htPath(z)
    vec2 p = htMul(ro.xy + rd.xy * tp - c, er) / sc;
    float w = HT_W / sc;
    float r2 = dot(p, p);
    if (r2 < 0.8 * 0.8 && r2 > 0.26 * 0.26) { // the tube lies between these circles (heart reach 0.674 / 0.39, + w + edge)
      float d = htHeart(p);
      float fwd = pix * tp / sc;
      float a = smoothstep(fwd, -fwd, abs(d) - w);
      a *= smoothstep(10.0 * HT_S, 7.0 * HT_S, z - ro.z) * smoothstep(0.2, 0.9, tp); // fade in far, out right at the lens
      if (a > 0.003) {
        vec2 g = normalize(vec2(htHeart(p + vec2(0.01, 0.0)) - d, htHeart(p + vec2(0.0, 0.01)) - d) + 1e-5);
        float s = clamp(d / w, -1.0, 1.0);
        vec3 n = normalize(vec3(htMul(g * s, vec2(er.x, -er.y)), -sqrt(1.0 - s * s)));
        vec3 r = reflect(rd, n);
        float k = fract(id * 0.25);
        vec3 base = k < 0.25 ? vec3(1.0, 0.35, 0.75) : k < 0.5 ? vec3(0.35, 0.88, 1.0) : k < 0.75 ? vec3(0.78, 0.6, 1.0) : vec3(1.0, 0.75, 0.9);
        base = mix(base, hue2rgb(fract(uHue + k)), 0.15); // a light tint from the drifting hue
        float fres = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
        vec3 cc = base * (0.22 + 0.8 * htEnv(r)) + vec3(1.0) * (pow(max(r.y, 0.0), 24.0) * 0.6 + fres * 0.35);
        vec2 gc = floor(p * 70.0);
        float gh = hash(gc + id);
        cc += vec3(1.0) * step(0.9, gh) * (0.5 + 0.5 * sin(t * 3.0 + gh * 400.0)) * 0.35 * smoothstep(9.0, 2.0, tp); // glitter
        cc = mix(cc, bg, smoothstep(4.0 * HT_S, 10.0 * HT_S, tp) * 0.6); // aerial haze toward the glow
        acc += (1.0 - A) * a * cc;
        A += (1.0 - A) * a;
        if (A > 0.97) break;
      }
    }
    z += HT_S;
    id += 1.0;
    e1 = htMul(e1, S1); e2 = htMul(e2, S2); e3 = htMul(e3, S3); er = htMul(er, SR); es = htMul(es, SS);
  }
  vec3 col = acc + (1.0 - A) * bg;
  col *= 1.0 + 0.03 * sw;
  col *= 1.0 - 0.2 * dot(q, q); // vignette
  float m = max(max(col.r, col.g), col.b);
  if (m > 0.85) col *= (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m; // roll off highlights, keep the hue
  gl_FragColor = vec4(col, 1.0);
}
` };
