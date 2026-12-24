import type { Scene } from '../scene';

/** Alpine Mirror: snowy fractal ranges over a perfectly still mirror lake, low drifting mist; the camera dollies along
 * the shore, cycling between a wide lens skimming the water and a long telephoto that stacks the far peaks flat */
export const ALPINE_MIRROR: Scene = { id: 'alpine', name: 'Alpine Mirror', glsl: `
/* The ranges are four matte-painting layers: ridged-noise profiles on vertical planes at growing depth. A ray tests
   them front to back (four 1D profiles instead of a heightfield march), the dolly gives true parallax between them,
   and the mirror is the same test on the reflected ray. */
vec3 alSun() { return normalize(vec3(-0.7, 0.45, -0.3)); }
float alZ(int i) { return i == 0 ? 75.0 : i == 1 ? 125.0 : i == 2 ? 195.0 : 300.0; }
float alProfile(float x, int i) {
  float fi = float(i);
  vec2 p = vec2(x * (0.035 / (1.0 + fi * 0.45)), fi * 7.3);
  float v = 0.0, a = 0.6;
  for (int o = 0; o < 3; o++) { float n = 1.0 - abs(2.0 * noise(p) - 1.0); v += a * n * n; p = p * vec2(2.2, 1.0) + vec2(1.3, 0.0); a *= 0.42; }
  float H = i == 0 ? 12.0 : i == 1 ? 26.0 : i == 2 ? 44.0 : 64.0;
  if (i == 0) return v * H - 2.0 + noise(vec2(x * 1.3, 0.0)) * 1.2; // pine tops on the near shore
  return v * H - 3.0;
}
vec3 alSky(vec3 rd) {
  vec3 col = mix(vec3(0.80, 0.92, 1.0), vec3(0.12, 0.42, 0.86), pow(max(rd.y, 0.0), 0.5));
  float sg = max(dot(rd, alSun()), 0.0), sg2 = sg * sg, sg4 = sg2 * sg2, sg8 = sg4 * sg4;
  col += vec3(1.0, 0.94, 0.8) * (sg8 * sg4 * 0.2 + sg8 * sg8 * sg8 * 0.15); // sun glow with a soft inner bloom
  if (rd.y > 0.01) { // thin high cirrus
    vec2 p = rd.xz / (rd.y + 0.15);
    float c = smoothstep(0.5, 0.85, noise(p * vec2(1.2, 4.0) + vec2(uTime * 0.01, 0.0)) * 0.7 + noise(p * 4.0) * 0.3);
    col = mix(col, vec3(1.0), c * 0.55 * smoothstep(0.0, 0.2, rd.y));
  }
  return col;
}
vec3 alLayer(int i, float x, float y, float t) {
  float fi = float(i);
  float top = alProfile(x, i);
  float slope = (alProfile(x + 0.5, i) - top) * 2.0;
  float below = top - y;
  // facets: below each point, the ridge slope a little to either side fans out into spurs and gullies under every peak
  float spread = below * 0.6;
  float sl = alProfile(x - spread + 0.5, i) - alProfile(x - spread, i);
  float sr = alProfile(x + spread + 0.5, i) - alProfile(x + spread, i);
  float f0 = noise(vec2(x, y) * 0.6 + fi * 9.0);
  float crest = exp(-below * (i == 0 ? 1.2 : 0.12));
  vec3 n = normalize(vec3(-(sl + sr) * 1.6 - slope * crest + (f0 - 0.5) * 0.5, 0.35 + 0.4 * crest + 0.3 * abs(sl - sr), -1.0));
  float dif = clamp(dot(n, alSun()) * 1.4 + 0.2, 0.0, 1.0);
  vec3 rock = mix(vec3(0.24, 0.25, 0.32), vec3(0.50, 0.46, 0.42), f0 * 0.7);
  vec3 pine = mix(vec3(0.05, 0.2, 0.13), vec3(0.14, 0.34, 0.2), noise(vec2(x * 1.5, y * 1.5)));
  vec3 col = mix(pine, rock, i == 0 ? 0.0 : smoothstep(2.0, 9.0, y + (f0 - 0.5) * 6.0));
  // snow on the upper part of every range behind the shore, lying where the face is flatter (n.y high)
  float line = top * 0.5 + 6.0 + (noise(vec2(x * 1.2, y * 0.25)) - 0.5) * 9.0; // streaks run downhill
  float snow = i == 0 ? 0.0 : smoothstep(line - 1.0, line + 1.0, y) * smoothstep(0.15, 0.4, n.y + crest * 0.2);
  col = mix(col, vec3(0.97, 0.98, 1.0), snow);
  col *= 0.3 + 0.85 * dif;
  col += vec3(0.05, 0.09, 0.17); // blue skylight in the shade
  // aerial perspective by depth, then the low mist bank lying on the water at the foot of every range
  col = mix(col, vec3(0.58, 0.74, 0.94), 1.0 - exp(-t * 0.002));
  float mist = exp(-max(y, 0.0) * 0.45) * (0.45 + 0.55 * noise(vec2(x * 0.03 + uTime * 0.04 * (1.0 + fi * 0.3), fi)));
  return mix(col, vec3(0.94, 0.97, 1.0), mist * 0.8);
}
vec3 alTrace(vec3 ro, vec3 rd) {
  if (rd.z > 0.0) {
    for (int i = 0; i < 4; i++) {
      float t = (alZ(i) - ro.z) / rd.z;
      vec3 p = ro + rd * t;
      if (p.y < (i == 0 ? 12.0 : i == 1 ? 26.0 : i == 2 ? 44.0 : 64.0) && p.y < alProfile(p.x, i)) return alLayer(i, p.x, p.y, t);
    }
  }
  return alSky(rd);
}
void main() {
  vec2 q = uv();
  // two framings eased into each other (~90 s): wide lens skimming the water <-> long telephoto on the far peaks
  float k = smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(uTime * 0.07 - 1.2));
  float x = uTime * 1.2; // dolly along the shore
  vec3 ro = vec3(x, mix(0.35, 1.6, k) + 0.08 * uBass, 0.0);
  vec3 ta = vec3(x + mix(4.0, 30.0 * sin(uTime * 0.011), k), mix(-1.2, 12.0, k), mix(40.0, 300.0, k));
  float focal = mix(0.8, 3.6, k * k); // ~100 degree wide down to a long lens
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, focal));
  vec3 col;
  if (rd.y >= 0.0) {
    col = alTrace(ro, rd);
  } else {
    float tw = -ro.y / rd.y;
    vec3 pw = ro + rd * tw;
    if (pw.z > alZ(0)) { col = alTrace(ro, rd); } else { // the near range reaches below the waterline
    // still water: a faint slow swell, a touch more with the bass; the reflection is the same layer test mirrored
    vec2 w = pw.xz * vec2(0.25, 0.6) + vec2(0.0, uTime * 0.2);
    float amp = (0.004 + 0.004 * uBass) * (1.0 + 4.0 * exp(-tw * 0.15)); // ripples read only close to the lens
    vec3 n = normalize(vec3((noise(w) - 0.5) * amp, 1.0, (noise(w + 4.3) - 0.5) * amp * 2.0));
    vec3 r = reflect(rd, n);
    r.y = max(r.y, 0.0005);
    float fres = 0.6 + 0.4 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    col = mix(mix(vec3(0.05, 0.24, 0.28), vec3(0.02, 0.14, 0.22), smoothstep(5.0, 60.0, tw)), alTrace(pw, r) * vec3(0.9, 0.96, 1.0), fres);
    col += vec3(1.0, 0.97, 0.9) * smoothstep(0.86, 0.98, noise(pw.xz * 3.0 + vec2(0.0, uTime * 0.3))) * pow(max(dot(r, alSun()), 0.0), 3.0) * 0.25 * exp(-tw * 0.03); // glitter on the still water
  } }
  col *= 1.0 + 0.03 * (0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0))); // a slow swell, half a beat wide (a raw uPulse flashed on the beat)
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(pow(col, vec3(0.92)), 1.0);
}
` };
