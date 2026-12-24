import type { Scene } from '../scene';
/** Bubble Meadow: iridescent soap bubbles drifting over a sunny green meadow, with soft bokeh up close */
export const BUBBLE_MEADOW: Scene = { id: 'bubbles3d', name: 'Bubble Meadow', glsl: `
float bmSw; // a slow swell, half a beat wide, from the beat phase (continuous, also in Calm mode)
float bmHill(vec2 p) {
  return 1.1 * sin(p.x * 0.09 + 0.5) * sin(p.y * 0.07) + 2.2 * sin(p.x * 0.031 - 1.0) + (0.5 * noise(p * 0.05) + 0.25 * noise(p * 0.1015 + vec2(1.7, 9.2))) * 2.6 - 1.22; // fbm octaves 1-2: the rest (< 0.57) folded into the offset
}
/* d noise / dp, analytic (noise() is smoothstep-blended value noise) */
vec2 bmNoiseD(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), k = a - b - c + hash(i + vec2(1.0, 1.0));
  return 6.0 * f * (1.0 - f) * vec2(b - a + k * u.y, c - a + k * u.x);
}
vec3 bmGround(vec3 p, float d) {
  // bmHill's slope, analytic: 2 noise gradients instead of 3 more hill samples
  vec2 x = p.xz;
  vec2 g = 1.1 * vec2(0.09 * cos(x.x * 0.09 + 0.5) * sin(x.y * 0.07), 0.07 * sin(x.x * 0.09 + 0.5) * cos(x.y * 0.07))
         + vec2(2.2 * 0.031 * cos(x.x * 0.031 - 1.0), 0.0)
         + 2.6 * (0.025 * bmNoiseD(x * 0.05) + 0.25 * 0.1015 * bmNoiseD(x * 0.1015 + vec2(1.7, 9.2)));
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  // detail only near the camera: wind, the third octave and the flowers are lost in the haze beyond
  float wind = d < 60.0 ? noise(p.xz * vec2(1.5, 0.6) + vec2(uTime * 1.2 + uHigh * 0.4, 0.0)) * 0.25 : 0.0; // grass waves in the wind
  float gn = d < 45.0 ? fbm3(p.xz * 0.35) + 0.047 : 0.5 * noise(p.xz * 0.35) + 0.25 * noise(p.xz * 0.7106 + vec2(1.7, 9.2)) + 0.19;
  vec3 grass = mix(vec3(0.25, 0.65, 0.21), vec3(0.61, 0.88, 0.36), smoothstep(0.25, 0.75, gn) * 0.7 + wind);
  float dif = max(dot(n, sunDir()), 0.0);
  float dew = 0.0;
  if (d < 20.0) { // daisies and buttercups up close, dew sparkle on the blades
    vec2 cell = floor(p.xz * 2.5);
    float k = hash(cell);
    vec2 f = fract(p.xz * 2.5) - 0.5 - (vec2(hash(cell + 7.1), hash(cell + 3.3)) - 0.5) * 0.5;
    float flower = step(0.9, k) * smoothstep(0.13, 0.08, length(f)) * smoothstep(20.0, 6.0, d);
    grass = mix(grass, k > 0.96 ? vec3(1.0, 0.85, 0.15) : vec3(1.0), flower);
    dew = step(0.93, fract(k * 91.7)) * smoothstep(20.0, 4.0, d) * smoothstep(0.2, 0.0, length(f + 0.15)) * dif;
  }
  vec3 col = grass * (0.4 + 0.85 * dif) + vec3(0.04, 0.08, 0.12) + vec3(0.9, 1.0, 0.9) * dew * 0.6;
  return mix(col, vec3(0.75, 0.9, 1.0), 1.0 - exp(-d * 0.007));
}
/* bubble i: centre and radius (w); fade: 0 while it appears and pops, else 1 */
/* w: sin(uTime * 0.31 + i * 2.1), sin(uTime * 0.7 + i), cos(uTime * 0.23 + i), advanced by the caller (no trig per bubble) */
vec4 bmBubble(int i, vec3 camP, vec3 w, out float fade) {
  float fi = float(i);
  // low-discrepancy sequences instead of hashes: this runs for every bubble on every pixel
  float k = fract(fi * 0.61803 + 0.31), k2 = fract(fi * 0.75488 + 0.17), k3 = fract(fi * 0.56984 + 0.73);
  const float life = 16.0;
  float tt = uTime * (0.35 + 0.25 * k2) + k3 * life;
  float y = mod(tt, life);
  float gen = floor(tt / life); // each new life starts somewhere else
  float kx = fract(gen * 0.61803 + fi * 0.38197 + k3 * 3.7);
  fade = smoothstep(0.0, 2.5, y) * smoothstep(life, life - 2.0, y);
  float r = (0.3 + 1.1 * k * k) * (1.0 + 0.3 * uBass) + 0.03 * bmSw * k;
  float gust = 0.3 * bmSw * (k2 - 0.5); // a soft puff of wind with each beat
  vec3 c = vec3((kx - 0.5) * 12.0 + w.x * 1.2 + y * 0.35 + gust, -1.2 + y * 0.6 + w.y * 0.25, 3.5 + k2 * 12.0 + w.z * 0.8);
  return vec4(camP + c, r);
}
vec3 bmEnv(vec3 r) {
  vec3 c = aeroSky(r);
  return r.y < 0.0 ? mix(vec3(0.75, 0.9, 1.0), vec3(0.3, 0.65, 0.25), smoothstep(0.0, -0.25, r.y)) : c;
}
vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  vec2 q = uv();
  bmSw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  vec3 camP = vec3(uTime * 0.6, 0.0, uTime * 0.4);
  vec3 ro = camP;
  ro.y = bmHill(ro.xz) + 0.75; // down in the grass: the bubbles float overhead against the sky
  camP.y = ro.y + 0.4;
  vec3 ta = ro + vec3(sin(uTime * 0.05) * 2.5 + 1.5, 2.3 + 0.5 * sin(uTime * 0.07), 10.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.2));
  vec3 col;
  // meadow heightfield (never above y 4.5)
  float d = 0.3, tG = 1e9;
  if (rd.y < 0.15) {
    for (int i = 0; i < 20; i++) {
      vec3 p = ro + rd * d;
      float h = p.y - bmHill(p.xz);
      if (h < 0.004 * d) { tG = d; break; }
      d += max(0.05, h * 0.9) + d * 0.07;
      if (d > 150.0 || (rd.y > 0.0 && p.y > 4.5)) break;
    }
    if (tG > 1e8 && rd.y < 0.0) tG = 300.0; // past 150 or out of steps: distant meadow lost in the haze
  }
  if (tG < 299.0) col = bmGround(ro + rd * tG, tG);
  else if (tG < 1e8) col = mix(vec3(0.36, 0.66, 0.5), vec3(0.55, 0.78, 0.82), smoothstep(-0.03, 0.0, rd.y)); // the far meadow meets the near ridge
  else {
    col = clouds(ro, rd, aeroSky(rd));
    // far blue-green downs on the horizon, two ridges, the further one paler
    float az = atan(rd.x, rd.z);
    float r1 = 0.03 + 0.035 * (0.5 + 0.5 * sin(az * 3.0 + 1.0)) + 0.015 * noise(vec2(az * 9.0, 0.0));
    float r2 = 0.012 + 0.03 * (0.5 + 0.5 * sin(az * 5.0 - 0.7)) + 0.01 * noise(vec2(az * 14.0, 3.0));
    col = mix(col, vec3(0.55, 0.78, 0.82), smoothstep(r1 + 0.002, r1 - 0.002, rd.y) * 0.85);
    col = mix(col, vec3(0.36, 0.66, 0.5), smoothstep(r2 + 0.002, r2 - 0.002, rd.y) * 0.9);
  }
  // soap bubbles, composited over what is behind them
  vec3 sd = sunDir();
  // the three wobble phases as unit vectors, turned by a fixed step per bubble
  vec2 w1 = vec2(cos(uTime * 0.31), sin(uTime * 0.31)), w2 = vec2(cos(uTime * 0.7), sin(uTime * 0.7)), w3 = vec2(cos(uTime * 0.23), sin(uTime * 0.23));
  const mat2 R21 = mat2(-0.50485, 0.86321, -0.86321, -0.50485), R1 = mat2(0.54030, 0.84147, -0.84147, 0.54030); // turn by 2.1 rad, 1 rad
  for (int i = 0; i < 9; i++) { // 9 bubbles: each costs every pixel its position maths
    float fade;
    vec4 b = bmBubble(i, camP, vec3(w1.y, w2.y, w3.x), fade);
    w1 = R21 * w1; w2 = R1 * w2; w3 = R1 * w3;
    vec3 oc = ro - b.xyz;
    float bb = dot(oc, rd), cc = dot(oc, oc) - b.w * b.w, h = bb * bb - cc;
    if (h <= 0.0) continue;
    float t = -bb - sqrt(h);
    if (t < 0.1 || t > tG) continue;
    vec3 n = (ro + rd * t - b.xyz) / b.w;
    float ct = max(dot(-rd, n), 0.0);
    // thin film: thinner at the top as the soap drains, swirling slowly
    float thick = 0.55 + 0.35 * noise(n.xy * 2.5 + n.z + uTime * 0.3 + float(i)) - 0.25 * n.y;
    vec3 film = 0.5 + 0.5 * cos(6.2832 * (thick * (2.2 + ct) + vec3(0.0, 0.33, 0.67)));
    vec3 r = reflect(rd, n);
    float rim = pow(1.0 - ct, 2.5);
    vec3 env = bmEnv(r);
    vec3 bc = col * (1.0 - 0.25 * rim) + film * env * (0.15 + 1.25 * rim);
    // white highlight arc (a reflected window of sky) and the hard sun glint
    float a1 = dot(r, normalize(vec3(-0.55, 0.7, -0.45))), a2 = dot(r, normalize(vec3(-0.35, 0.55, -0.75)));
    bc += vec3(1.0) * smoothstep(0.9, 0.93, a1) * smoothstep(0.93, 0.9, a2) * 0.8; // crescent
    bc += vec3(1.0) * smoothstep(0.985, 0.99, dot(r, normalize(vec3(0.5, -0.3, -0.8)))) * 0.35; // small bounce glint
    bc += vec3(1.0, 0.97, 0.9) * (pow(max(dot(r, sd), 0.0), 300.0) * 4.0 + pow(max(dot(r, sd), 0.0), 20.0) * 0.2);
    // back wall: a faint second rim seen through the bubble
    bc += film.zxy * 0.08 * smoothstep(0.3, 0.0, ct);
    col = mix(col, bc, fade * (0.6 + 0.4 * smoothstep(0.0, 0.2, ct)));
  }
  // soft bokeh discs drifting in front of the lens
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    vec4 kh = fract(hash(vec2(fk, 1.0)) * vec4(1.0, 13.17, 71.31, 243.7) + vec4(0.0, 0.31, 0.57, 0.83)); // one hash, four numbers
    vec2 bp = vec2(fract(kh.x + uTime * (0.005 + 0.004 * fk)) * 2.4 - 1.2, kh.y - 0.5 + 0.05 * sin(uTime * 0.2 + fk));
    float br = 0.05 + 0.1 * kh.z;
    float dd = length(q - bp);
    float disc = smoothstep(br, br - 0.015, dd) * (0.6 + 0.4 * smoothstep(br * 0.5, br, dd));
    col += mix(vec3(0.6, 1.0, 0.8), vec3(0.6, 0.9, 1.0), kh.w) * disc * (0.06 + 0.05 * uHigh);
  }
  col += vec3(1.0, 0.92, 0.75) * pow(max(dot(rd, sunDir()), 0.0), 6.0) * 0.07; // sun bloom
  col *= 1.0 + bmSw * 0.025;
  vec3 over = max(col - 0.75, 0.0); // soft shoulder: facing the sun stays blue-white, not a flat white slab
  col = min(col, 0.75) + 0.25 * (1.0 - exp(-over * 4.0));
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(vec3(l), col, 1.12);
  gl_FragColor = vec4(cfRoll(col), 1.0);
}
` };
