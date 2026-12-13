import type { Scene } from '../scene';
/** Bubble Meadow: iridescent soap bubbles drifting over a sunny green meadow, with soft bokeh up close */
export const BUBBLE_MEADOW: Scene = { id: 'bubbles3d', name: 'Bubble Meadow', glsl: `
float bmHill(vec2 p) {
  return 1.1 * sin(p.x * 0.09 + 0.5) * sin(p.y * 0.07) + 2.2 * sin(p.x * 0.031 - 1.0) + fbm(p * 0.05) * 2.6 - 1.5;
}
vec3 bmGround(vec3 p, float d) {
  float e = 0.25;
  vec3 n = normalize(vec3(bmHill(p.xz - vec2(e, 0.0)) - bmHill(p.xz + vec2(e, 0.0)), 2.0 * e, bmHill(p.xz - vec2(0.0, e)) - bmHill(p.xz + vec2(0.0, e))));
  float wind = noise(p.xz * vec2(1.5, 0.6) + vec2(uTime * (0.8 + uHigh * 2.0), 0.0)) * 0.25; // grass waves in the wind
  vec3 grass = mix(vec3(0.25, 0.65, 0.21), vec3(0.61, 0.88, 0.36), smoothstep(0.25, 0.75, fbm(p.xz * 0.35)) * 0.7 + wind);
  // daisies and buttercups up close
  vec2 cell = floor(p.xz * 2.5);
  float k = hash(cell);
  vec2 f = fract(p.xz * 2.5) - 0.5 - (vec2(hash(cell + 7.1), hash(cell + 3.3)) - 0.5) * 0.5;
  float flower = step(0.9, k) * smoothstep(0.13, 0.08, length(f)) * smoothstep(20.0, 6.0, d);
  grass = mix(grass, k > 0.96 ? vec3(1.0, 0.85, 0.15) : vec3(1.0), flower);
  float dif = max(dot(n, sunDir()), 0.0);
  vec3 col = grass * (0.4 + 0.85 * dif) + vec3(0.04, 0.08, 0.12);
  return mix(col, vec3(0.75, 0.9, 1.0), 1.0 - exp(-d * 0.007));
}
/* bubble i: centre and radius (w); fade: 0 while it appears and pops, else 1 */
vec4 bmBubble(int i, vec3 camP, out float fade) {
  float fi = float(i);
  float k = hash(vec2(fi, 3.7)), k2 = hash(vec2(fi, 9.1)), k3 = hash(vec2(fi, 1.3));
  const float life = 16.0;
  float tt = uTime * (0.35 + 0.25 * k2) + k3 * life;
  float y = mod(tt, life);
  float gen = floor(tt / life); // each new life starts somewhere else
  float kx = hash(vec2(fi, gen + 0.5));
  fade = smoothstep(0.0, 2.5, y) * smoothstep(life, life - 2.0, y);
  float r = (0.22 + 0.75 * k * k) * (1.0 + 0.3 * uBass) + 0.05 * uPulse * k;
  float gust = 1.2 * (1.0 - uPulse) * uPulse * (k2 - 0.5); // a puff of wind after each beat, zero at the beat so nothing snaps
  vec3 c = vec3((kx - 0.5) * 14.0 + sin(uTime * 0.31 + fi * 2.1) * 1.2 + y * 0.35 + gust,
                -1.2 + y * 0.55 + sin(uTime * 0.7 + fi) * 0.25,
                4.0 + k2 * 13.0 + cos(uTime * 0.23 + fi) * 0.8);
  return vec4(camP + c, r);
}
vec3 bmEnv(vec3 r) {
  vec3 c = aeroSky(r);
  return r.y < 0.0 ? mix(vec3(0.75, 0.9, 1.0), vec3(0.3, 0.65, 0.25), smoothstep(0.0, -0.25, r.y)) : c;
}
void main() {
  vec2 q = uv();
  vec3 camP = vec3(uTime * 0.6, 0.0, uTime * 0.4);
  vec3 ro = camP;
  ro.y = bmHill(ro.xz) + 1.7;
  camP.y = ro.y;
  vec3 ta = ro + vec3(sin(uTime * 0.05) * 2.5 + 1.5, 0.7 + 0.4 * sin(uTime * 0.07), 10.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.5));
  vec3 col = clouds(ro, rd, aeroSky(rd));
  // meadow heightfield
  float d = 0.3, tG = 1e9;
  if (rd.y < 0.15) {
    for (int i = 0; i < 80; i++) {
      vec3 p = ro + rd * d;
      float h = p.y - bmHill(p.xz);
      if (h < 0.004 * d) { tG = d; break; }
      d += max(0.05, h * 0.5) + d * 0.01;
      if (d > 300.0) break;
    }
    if (tG > 1e8 && rd.y < 0.0) tG = 300.0; // ran out of steps: distant meadow lost in the haze
    if (tG < 1e8) col = bmGround(ro + rd * tG, tG);
  }
  // soap bubbles, composited over what is behind them
  vec3 sd = sunDir();
  for (int i = 0; i < 12; i++) {
    float fade;
    vec4 b = bmBubble(i, camP, fade);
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
  for (int k = 0; k < 7; k++) {
    float fk = float(k);
    vec2 bp = vec2(fract(hash(vec2(fk, 1.0)) + uTime * (0.005 + 0.004 * fk)) * 2.4 - 1.2, hash(vec2(fk, 2.0)) - 0.5 + 0.05 * sin(uTime * 0.2 + fk));
    float br = 0.05 + 0.1 * hash(vec2(fk, 3.0)) + 0.01 * uPulse;
    float dd = length(q - bp);
    float disc = smoothstep(br, br - 0.015, dd) * (0.6 + 0.4 * smoothstep(br * 0.5, br, dd));
    col += mix(vec3(0.6, 1.0, 0.8), vec3(0.6, 0.9, 1.0), hash(vec2(fk, 4.0))) * disc * (0.06 + 0.05 * uHigh);
  }
  col *= 1.0 + uPulse * 0.05;
  vec3 over = max(col - 0.75, 0.0); // soft shoulder: facing the sun stays blue-white, not a flat white slab
  col = min(col, 0.75) + 0.25 * (1.0 - exp(-over * 4.0));
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(vec3(l), col, 1.12);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
` };
