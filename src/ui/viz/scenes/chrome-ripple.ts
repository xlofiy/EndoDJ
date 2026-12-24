import type { Scene } from '../scene';
/** Chrome Ripple: straight down onto a pool of liquid chrome; a chrome ball lands on every beat and its rings spread */
export const CHROME_RIPPLE: Scene = { id: 'ripple', name: 'Chrome Ripple', glsl: `
const float CR_BR = 0.5;   // ball radius
const float CR_V = 0.85;   // ring speed, units per beat
const float CR_K = 9.0;    // ripple wavenumber
/* beat clock: whole beats plus the phase recovered from the pulse; free-running at 120 bpm without a grid */
float crClock() {
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  return (uBeat == 0.0 && uPulse < 0.001) ? uTime * 2.0 : uBeat + ph;
}
/* one source: 4 rings of ages x..x+3 beats; returns dh/dr summed (radial slope) */
float crRings(float r, float x, float amp) {
  float s = 0.0;
  float f = 1.0 / (1.0 + 0.35 * r), df = -0.35 * f * f; // spreading falloff
  float ph = CR_K * (r - x * CR_V);
  float sn = sin(ph), cs = cos(ph);
  const float RC = 0.202570, RS = 0.979268; // cos / sin of CR_K * CR_V: the phase falls by this every ring
  for (int k = 0; k < 4; k++) {
    float a = x + float(k);
    float e = smoothstep(0.0, 0.25, a) * (1.0 - a * 0.25); // born at 0, gone by age 4
    float d = a * CR_V - r; // distance behind the front
    float w = d > 0.0 ? exp(-d * 0.55) : exp(-d * d * 30.0);
    float dw = d > 0.0 ? -0.55 * w : -60.0 * d * w; // dW/dd
    // h = amp e sn w f, with dd/dr = -1
    s += amp * e * (CR_K * cs * w * f + sn * dw * f + sn * w * df);
    float s2 = sn * RC - cs * RS; cs = cs * RC + sn * RS; sn = s2; // phase - K V
  }
  return s * smoothstep(0.0, 0.35, r); // no cusp at the source, where the slope direction flips
}
/* a long soft strip light at azimuth az (the drift is already in ang) and elevation el */
float crStrip(float ang, float y, float az, float el) {
  float daz = abs(mod(ang - az, 6.28318) - 3.14159);
  return smoothstep(0.32, 0.2, daz) * smoothstep(0.13, 0.06, abs(y - el));
}
/* studio dome: steel low, white high, an off-zenith softbox and soft lime / cyan / white panels that turn with the mids */
vec3 crDome(vec3 d) {
  float y = d.y;
  vec3 col = mix(vec3(0.2, 0.22, 0.19), vec3(0.86, 0.9, 0.94), smoothstep(-0.4, 0.35, y));
  col = mix(col, vec3(0.42, 0.56, 0.68), smoothstep(0.45, 0.6, y) * smoothstep(0.85, 0.7, y)); // steel band: dark ring lines
  col = mix(col, vec3(0.95, 0.97, 0.98), smoothstep(0.8, 0.95, y));
  col += vec3(0.25) * smoothstep(0.9, 0.99, dot(d, normalize(vec3(0.35, 1.0, 0.25)))); // softbox
  float sp = uTime * 0.07 + uMid * 0.3; // the lights drift, never jump, with the mids
  vec3 lime = vec3(0.55, 0.92, 0.25), cyan = vec3(0.35, 0.8, 0.97);
  vec3 pcE = mix(lime, cyan, fract(uMid * 0.5) > 0.5 ? 1.0 - uMid : uMid); // strips 0, 2, 4 (1 and 3 are white)
  float ang = atan(d.z, d.x) - sp + 3.14159; // once, not per strip; strip azimuths and elevations are constants
  col = mix(col, pcE, crStrip(ang, y, 0.00000, 0.40000));
  col = mix(col, vec3(1.2), crStrip(ang, y, 1.27323, 0.58540));
  col = mix(col, pcE, crStrip(ang, y, 2.47996, 0.47080));
  col = mix(col, vec3(1.2), crStrip(ang, y, 3.81958, 0.65620));
  col = mix(col, pcE, crStrip(ang, y, 4.96016, 0.54160)); // steady: these are lights
  return col;
}
float crBall(vec3 ro, vec3 rd, vec3 c) {
  vec3 oc = ro - c;
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + CR_BR * CR_BR;
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : 1e9;
}
/* the ball reflects the dome above and the pool (the dome again, flipped and darkened) below */
vec3 crBallShade(vec3 p, vec3 rd, vec3 c) {
  vec3 n = normalize(p - c);
  vec3 r = reflect(rd, n);
  vec3 col = r.y > 0.0 ? crDome(r) : crDome(vec3(r.x, -r.y, r.z)) * 0.72;
  col *= vec3(0.93, 0.96, 1.0);
  return col + vec3(1.0) * pow(max(dot(r, normalize(vec3(0.3, 1.0, 0.2))), 0.0), 120.0) * 1.5;
}
/* screen-space bokeh: one soft disc per hashed cell, more of them with the highs */
float crBokeh(vec2 q, float scale, float seed) {
  vec2 g = q * scale + vec2(seed, uTime * 0.05 * scale * 0.25);
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash(id + seed);
  if (h > 0.08 + uHigh * 0.2) return 0.0;
  vec2 o = vec2(hash(id + 3.7), hash(id + 9.1)) - 0.5;
  float rad = 0.18 + 0.18 * hash(id + 5.3);
  float d = length(f - o * (0.9 - 2.0 * rad));
  float tw = 0.6 + 0.4 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
  return smoothstep(rad, rad * 0.75, d) * (0.6 + 0.4 * smoothstep(rad * 0.5, rad, d)) * tw;
}
vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  vec2 q = uv();
  float bt = crClock();
  float x = fract(bt);
  float bass = clamp(uBass, 0.0, 1.0);
  // the ball lands on the beat (x = 0) and is airborne between; apex 0.8..2.0 above the surface
  float hop = (0.8 + 1.2 * bass) * 4.0 * x * (1.0 - x);
  vec3 bc = vec3(0.0, CR_BR - 0.08 + hop, 0.0); // centre at most 2.42, top 2.92: the camera at y 6 is far above

  // camera: fixed height 6, look-down point drifts on a circle of 0.6, a slight tilt, slow roll of the frame
  float t = uTime;
  vec3 ta = vec3(cos(t * 0.11) * 0.6, 0.0, sin(t * 0.11) * 0.6);
  vec3 ro = vec3(sin(t * 0.07) * 0.9, 6.0, cos(t * 0.09) * 0.9);
  vec3 fw = normalize(ta - ro);
  float ra = t * 0.03;
  vec3 up = vec3(sin(ra), 0.0, cos(ra)); // horizontal up vector: never parallel to the near-vertical view
  vec3 rt = normalize(cross(up, fw));
  vec3 rd = normalize(mat3(rt, cross(fw, rt), fw) * vec3(q, 1.25));

  float tb = crBall(ro, rd, bc);
  float tp = -ro.y / rd.y; // rd.y < -0.5 always: view axis within 15 deg of vertical, half-diagonal FOV 39 deg
  vec3 col;
  if (tb < tp) {
    col = crBallShade(ro + rd * tb, rd, bc);
  } else {
    vec3 p = ro + rd * tp;
    float amp = 0.04 + 0.065 * bass;
    vec2 g = vec2(0.0);
    // the landing ball at the centre
    float r0 = length(p.xz);
    g += crRings(r0, x, amp) * p.xz / max(r0, 1e-3);
    // splash droplets land half a beat later at two slowly turning spots: interference with the main rings
    float x2 = fract(bt + 0.5);
    float sa = t * 0.05;
    vec2 s1 = vec2(cos(sa), sin(sa)) * 2.3, s2 = vec2(cos(sa + 2.4), sin(sa + 2.4)) * 2.7;
    vec2 d1 = p.xz - s1, d2 = p.xz - s2;
    float r1 = length(d1), r2 = length(d2);
    g += crRings(r1, x2, amp * 0.45) * d1 / max(r1, 1e-3);
    g += crRings(r2, x2, amp * 0.35) * d2 / max(r2, 1e-3);
    // fine shimmer with the highs, and a slow ambient swell
    g += p.xz / max(r0, 1e-3) * sin(r0 * 26.0 - t * 7.0) * 0.05 * uHigh * exp(-r0 * 0.5);
    g += vec2(cos(p.z * 1.3 + t * 0.6), cos(p.x * 1.1 - t * 0.5)) * 0.015;
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
    vec3 r = reflect(rd, n);
    float trb = crBall(p, r, bc);
    vec3 refl = crDome(r);
    if (trb < 1e8) { // the ball seen in the ripples: dome gradient only, its panels and glints would only alias here
      vec3 rb = reflect(r, normalize(p + r * trb - bc));
      refl = mix(vec3(0.3, 0.33, 0.36), vec3(0.85, 0.89, 0.93), smoothstep(-0.4, 0.8, rb.y));
    }
    float fres = 0.78 + 0.22 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    col = refl * fres * vec3(0.95, 0.97, 1.0);
    // contact shade under the ball: closer ball, darker and tighter
    float dc = length(p.xz - bc.xz);
    float hgt = bc.y - CR_BR;
    col *= 1.0 - 0.35 * smoothstep(CR_BR * 1.3 + hgt * 0.5, CR_BR * 0.5, dc) / (1.0 + hgt * 0.8);
  }
  // bokeh glints floating over the lens
  float bk = crBokeh(q, 5.0, 1.3) + crBokeh(q * 1.3 + 0.37, 8.0, 7.9) * 0.7;
  col = mix(col, vec3(0.92, 0.99, 1.0), clamp(bk * (0.35 + 0.35 * uHigh), 0.0, 0.8));
  col *= 1.0 - 0.18 * dot(q, q); // vignette
  col *= 1.0 + 0.025 * (0.5 - 0.5 * cos(6.2832 * fract(bt))); // a slow swell, half a beat wide
  gl_FragColor = vec4(cfRoll(col), 1.0);
}
` };
