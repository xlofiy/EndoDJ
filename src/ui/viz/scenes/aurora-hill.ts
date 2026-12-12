import type { Scene } from '../scene';
/** Aurora Hill: a smooth green hill and a still lake under a starry night sky with flowing Vista-style aurora curtains */
export const AURORA_HILL: Scene = { id: 'aurora', name: 'Aurora Hill', glsl: `
float ahGround(vec2 p) {
  vec2 a = p - vec2(-18.0, 45.0), b = p - vec2(40.0, 80.0);
  float h = 10.0 * exp(-dot(a, a) / 500.0) + 7.0 * exp(-dot(b, b) / 700.0);
  return h + sin(p.x * 0.06) * sin(p.y * 0.05) * 0.6 - 1.0;
}
/* aurora: soft folded curtains sampled on stacked sheets of sky */
vec3 ahAurora(vec3 ro, vec3 rd, int n) {
  vec3 acc = vec3(0.0);
  if (rd.y <= 0.0) return acc;
  float sway = 0.6 + 0.9 * uBass;
  float jit = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))); // fine ordered dither
  for (int i = 0; i < 36; i++) {
    if (i >= n) break;
    float f = (float(i) + jit) / float(n); // dithered sheets: no slicing bands
    float h = 16.0 + f * 30.0;
    float t = (h - ro.y) / rd.y;
    vec2 p = ro.xz + rd.xz * t;
    if (t > 400.0) break;
    float w = uTime * 0.12;
    float z1 = 55.0 + sin(p.x * 0.03 + w) * 14.0 * sway + sin(p.x * 0.071 - w * 1.3) * 6.0;
    float z2 = 95.0 + sin(p.x * 0.022 - w * 0.8 + 2.0) * 18.0 * sway + sin(p.x * 0.09 + w) * 4.0;
    float c1 = exp(-pow((p.y - z1) * 0.11, 2.0));
    float c2 = exp(-pow((p.y - z2) * 0.085, 2.0)) * 0.8;
    float rays = 0.15 + 1.6 * pow(noise(vec2(p.x * 0.35 + uTime * 0.3, f * 1.5)), 2.0); // vertical folds
    float fall = smoothstep(0.0, 0.05, f) * (exp(-f * 4.0) + 0.15); // sharp lower hem, fading up
    vec3 col = mix(vec3(0.25, 1.0, 0.45), vec3(0.1, 0.75, 0.85), smoothstep(0.05, 0.35, f));
    col = mix(col, vec3(0.15, 0.4, 1.0), smoothstep(0.35, 0.8, f));
    col = mix(col, vec3(0.75, 0.6, 1.0), smoothstep(0.8, 1.0, f) * 0.5);
    acc += col * (c1 + c2) * rays * fall;
  }
  return acc * (4.5 / float(n)) * (0.55 + 0.6 * uBass + 0.25 * uPulse);
}
vec3 ahSky(vec3 ro, vec3 rd, int n) {
  float y = max(rd.y, 0.0);
  vec3 col = mix(vec3(0.05, 0.2, 0.34), vec3(0.03, 0.09, 0.22), smoothstep(0.0, 0.25, y));
  col = mix(col, vec3(0.01, 0.03, 0.1), smoothstep(0.25, 0.9, y));
  // stars, twinkling with the highs
  vec2 sp = vec2(atan(rd.x, rd.z), rd.y) * 160.0;
  vec2 si = floor(sp);
  float s = hash(si);
  if (s > 0.965) {
    float d = length(fract(sp) - 0.5 - (vec2(hash(si + 3.1), hash(si + 7.7)) - 0.5) * 0.6);
    float tw = 0.55 + 0.45 * sin(uTime * (2.0 + 6.0 * hash(si + 1.3)) + s * 40.0);
    col += vec3(0.85, 0.93, 1.0) * smoothstep(0.12, 0.0, d) * tw * (0.5 + 0.9 * uHigh) * smoothstep(0.02, 0.2, y);
  }
  return col + ahAurora(ro, rd, n);
}
void main() {
  vec2 q = uv();
  float t = uTime * 0.05;
  vec3 ro = vec3(sin(t) * 6.0, 3.0 + sin(t * 1.7) * 0.3, cos(t * 0.7) * 4.0 - 4.0);
  vec3 ta = vec3(sin(t * 0.8) * 4.0 - 3.0, 10.0, 50.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.3));
  vec3 col = ahSky(ro, rd, 36);
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float d = 0.5;
  bool hit = false;
  for (int i = 0; i < 80; i++) {
    vec3 p = ro + rd * d;
    float h = p.y - ahGround(p.xz);
    if (h < 0.003 * d) { hit = true; break; }
    d += max(0.08, h * 0.5) + d * 0.005;
    if (d > 260.0 || d > tW) break;
  }
  if (hit && d < tW) {
    vec3 p = ro + rd * d;
    float e = 0.15;
    vec3 n = normalize(vec3(ahGround(p.xz - vec2(e, 0.0)) - ahGround(p.xz + vec2(e, 0.0)), 2.0 * e, ahGround(p.xz - vec2(0.0, e)) - ahGround(p.xz + vec2(0.0, e))));
    vec3 glow = vec3(0.25, 0.85, 0.6) * (0.5 + 0.6 * uBass);
    float grass = noise(p.xz * 1.5) * 0.5 + noise(p.xz * 6.0) * 0.25;
    vec3 base = mix(vec3(0.01, 0.07, 0.03), vec3(0.13, 0.48, 0.16), smoothstep(-0.5, 9.0, p.y) + grass * 0.25);
    vec3 L = normalize(vec3(0.0, 0.8, 1.0)); // the aurora is ahead and above
    col = base * (0.25 + 0.75 * max(dot(n, L), 0.0)) * (0.7 + 0.5 * glow);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    col += glow * rim * 0.3 * max(dot(n, L), 0.0); // aurora light sliding over the crest
    col += glow * 0.12 * pow(max(dot(reflect(rd, n), L), 0.0), 6.0); // soft sheen on the smooth slope
    col = mix(col, vec3(0.05, 0.18, 0.3), 1.0 - exp(-d * 0.008));
  } else if (tW < 1e8) {
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * 0.4 + uTime * 0.15;
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.04, 1.0, (noise(w + 5.0) - 0.5) * 0.04));
    vec3 r = reflect(rd, n);
    float fres = 0.25 + 0.75 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    col = mix(vec3(0.0, 0.04, 0.08), ahSky(p, r, 14), fres);
    col = mix(col, vec3(0.05, 0.18, 0.3), 1.0 - exp(-tW * 0.008));
  }
  col += vec3(0.2, 0.7, 0.5) * 0.04 * uPulse;
  col = 1.0 - exp(-col * 1.4);
  gl_FragColor = vec4(pow(col, vec3(0.95)), 1.0);
}
` };
