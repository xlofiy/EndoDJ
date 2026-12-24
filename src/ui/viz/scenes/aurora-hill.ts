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
  float jit = hash(gl_FragCoord.xy * 0.731); // white-noise dither: an ordered one showed as diagonal hatching
  float fn = float(n);
  // sheet i sits at height 16 + 30 f, f = (i + jit) / n: its hit point moves linearly with i, so the four
  // curtain sines advance by a fixed angle per sheet: turn unit vectors instead of calling sin() per sheet
  vec2 p0 = ro.xz + rd.xz * ((16.0 + 30.0 * jit / fn - ro.y) / rd.y), dp = rd.xz * (30.0 / fn / rd.y);
  float w = uTime * 0.12;
  vec4 a0 = vec4(p0.x * 0.03 + w, p0.x * 0.071 - w * 1.3, p0.x * 0.022 - w * 0.8 + 2.0, p0.x * 0.09 + w);
  vec4 da = dp.x * vec4(0.03, 0.071, 0.022, 0.09);
  vec4 sn = sin(a0), cs = cos(a0), dsn = sin(da), dcs = cos(da);
  for (int i = 0; i < 20; i++) {
    if (i >= n) break;
    float f = (float(i) + jit) / fn; // dithered sheets: no slicing bands
    vec2 p = p0 + dp * float(i);
    if ((16.0 + 30.0 * f - ro.y) / rd.y > 400.0) break;
    float z1 = 55.0 + sn.x * 14.0 * sway + sn.y * 6.0;
    float z2 = 95.0 + sn.z * 18.0 * sway + sn.w * 4.0;
    vec4 s2 = sn * dcs + cs * dsn; cs = cs * dcs - sn * dsn; sn = s2; // on to the next sheet
    float e1 = (p.y - z1) * 0.11, e2 = (p.y - z2) * 0.085;
    // exp(-e * e) as (1 - e * e / 32) ^ 32 (within 2 / 255 here): 5 squarings cost less than an exp
    vec2 g = max(1.0 - vec2(e1 * e1, e2 * e2) * (1.0 / 32.0), 0.0);
    g *= g; g *= g; g *= g; g *= g; g *= g;
    float c1 = g.x, c2 = g.y * 0.8;
    if (c1 + c2 < 0.004) continue; // between the curtains: skip the folds
    float rx = p.x * 0.35 + uTime * 0.3 + f, ri = floor(rx), rf = rx - ri; // 1D value noise, leaning a little up the sheets: 2 hashes, not 4
    float rn = mix(hash(vec2(ri, 0.5)), hash(vec2(ri + 1.0, 0.5)), rf * rf * (3.0 - 2.0 * rf));
    float rays = 0.15 + 1.6 * rn * rn; // vertical folds
    float fall = smoothstep(0.0, 0.05, f) * (exp(-f * 4.0) + 0.15); // sharp lower hem, fading up
    vec3 col = mix(vec3(0.25, 1.0, 0.45), vec3(0.1, 0.75, 0.85), smoothstep(0.05, 0.35, f));
    col = mix(col, vec3(0.15, 0.4, 1.0), smoothstep(0.35, 0.8, f));
    col = mix(col, vec3(0.75, 0.6, 1.0), smoothstep(0.8, 1.0, f) * 0.5);
    acc += col * (c1 + c2) * rays * fall;
  }
  return acc * (4.5 / fn) * (0.75 + 0.25 * uBass); // a light source: barely moves with the music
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
    col += vec3(0.85, 0.93, 1.0) * smoothstep(0.12, 0.0, d) * tw * (0.7 + 0.3 * uHigh) * smoothstep(0.02, 0.2, y);
  }
  // a thin crescent moon low on the left, with a soft halo (steady)
  vec3 md = normalize(vec3(-0.55, 0.22, 0.8));
  float m = dot(rd, md);
  float disc = smoothstep(0.99955, 0.99975, m);
  float bite = smoothstep(0.99955, 0.99975, dot(rd, normalize(md + vec3(0.012, 0.006, 0.0))));
  col += vec3(1.0, 0.97, 0.88) * disc * (1.0 - bite) * 0.9 + vec3(0.4, 0.55, 0.8) * pow(max(m, 0.0), 300.0) * 0.25;
  return col + ahAurora(ro, rd, n);
}
void main() {
  vec2 q = uv();
  float t = uTime * 0.05;
  // low over the lake, well back from the hills: a wide mirror below, the aurora filling the sky above
  vec3 ro = vec3(sin(t) * 6.0, 1.3 + sin(t * 1.7) * 0.2, cos(t * 0.7) * 4.0 - 16.0);
  vec3 ta = vec3(sin(t * 0.8) * 4.0 - 3.0, 9.5, 50.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.15));
  vec3 col;
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float d = 0.5;
  bool hit = false;
  // the ground's slope stays under 0.5, so the height above it shrinks by at most k per unit of ray:
  // h / k is a safe step, and a ray climbing faster than any slope (k <= 0) never meets the hills
  float k = 0.5 * length(rd.xz) - rd.y;
  for (int i = 0; i < 64; i++) {
    if (k <= 0.0) break;
    vec3 p = ro + rd * d;
    float h = p.y - ahGround(p.xz);
    if (h < 0.003 * d) { hit = true; break; }
    d += max(0.08, h / k) + d * 0.008;
    if (d > 260.0 || d > tW || (rd.y > 0.0 && p.y > 10.5)) break; // the hills top out below 10
  }
  if (hit && d < tW) {
    vec3 p = ro + rd * d;
    float e = 0.15;
    vec3 n = normalize(vec3(ahGround(p.xz - vec2(e, 0.0)) - ahGround(p.xz + vec2(e, 0.0)), 2.0 * e, ahGround(p.xz - vec2(0.0, e)) - ahGround(p.xz + vec2(0.0, e))));
    vec3 glow = vec3(0.25, 0.85, 0.6) * (0.65 + 0.2 * uBass);
    float grass = noise(p.xz * 1.5) * 0.5 + noise(p.xz * 6.0) * 0.25;
    vec3 base = mix(vec3(0.005, 0.035, 0.03), vec3(0.06, 0.3, 0.14), smoothstep(-0.5, 9.0, p.y) + grass * 0.25); // night: darker, the aurora does the lighting
    vec3 L = normalize(vec3(0.0, 0.8, 1.0)); // the aurora is ahead and above
    col = base * (0.25 + 0.75 * max(dot(n, L), 0.0)) * (0.7 + 0.5 * glow);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    col += glow * rim * 0.55 * smoothstep(-0.2, 0.6, dot(n, L)); // aurora light sliding over the crest
    col += glow * 0.12 * pow(max(dot(reflect(rd, n), L), 0.0), 6.0); // soft sheen on the smooth slope
    col = mix(col, vec3(0.03, 0.1, 0.17), 1.0 - exp(-d * 0.005));
  } else if (tW < 1e8) {
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * 0.4 + uTime * 0.15;
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.04, 1.0, (noise(w + 5.0) - 0.5) * 0.04));
    vec3 r = reflect(rd, n);
    float fres = 0.25 + 0.75 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    col = mix(vec3(0.0, 0.04, 0.08), ahSky(p, r, 10), fres);
    col = mix(col, vec3(0.05, 0.18, 0.3), 1.0 - exp(-tW * 0.008));
    col += vec3(0.2, 0.55, 0.5) * 0.12 * exp(-abs(rd.y) * 40.0); // mist lying on the far water
  } else {
    col = ahSky(ro, rd, 20);
  }
  col *= 1.0 + 0.02 * (0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0))); // a slow swell, half a beat wide
  col = 1.0 - exp(-col * 1.4);
  gl_FragColor = vec4(col * (1.13379 + col * (-0.25481 + col * 0.12305)), 1.0); // pow(col, 0.95) within 0.6 / 255: pow costs a log and an exp per channel
}
` };
