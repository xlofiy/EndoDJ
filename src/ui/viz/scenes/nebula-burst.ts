import type { Scene } from '../scene';

/** Nebula Burst: soft magenta aurora streaks fan out of one point in deep space, a tilted spiral galaxy behind, stars streaming past */
export const NEBULA_BURST: Scene = { id: 'nebula', name: 'Nebula Burst', glsl: `
mat2 nbRot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main() {
  float t = uTime;
  // camera: no geometry at all, only a gentle roll and a slow glide in and out
  vec2 p = nbRot(0.1 * sin(t * 0.11)) * uv();
  p *= 1.0 - 0.06 * sin(t * 0.045);
  vec2 B = vec2(0.05, -0.17);       // burst point, just below centre
  vec2 d = p - B;
  float r = length(d);
  vec2 dir = d / max(r, 1e-4);

  // deep violet space with faint dust
  vec3 col = mix(vec3(0.06, 0.025, 0.12), vec3(0.17, 0.1, 0.31), smoothstep(1.1, 0.0, length(p - vec2(0.1, 0.1))));
  float dust = fbm(p * 2.0 + vec2(t * 0.01, -t * 0.006));
  col += vec3(0.34, 0.14, 0.39) * smoothstep(0.42, 0.85, dust) * 0.45;

  // galaxy: a tilted log-spiral disc with a warm core, in the upper third
  vec2 g = nbRot(0.45) * (p - vec2(-0.45, 0.25)) * 0.75;
  g.y /= 0.36;
  float gr = length(g), gth = atan(g.y, g.x);
  float arms = 0.5 + 0.5 * sin(2.0 * gth + log(gr + 0.015) * 5.5 - t * 0.12);
  arms = arms * arms * (0.7 + 0.6 * noise(g * 18.0));
  float disc = exp(-gr * 6.5) * (0.25 + 0.75 * arms) * smoothstep(0.65, 0.2, gr);
  col += mix(vec3(0.43, 0.24, 0.55), vec3(0.95, 0.75, 0.9), exp(-gr * 9.0)) * disc * 1.1;
  col += vec3(1.0, 0.89, 0.69) * (exp(-gr * gr * 600.0) * 1.1 + exp(-gr * 14.0) * 0.25);

  // the burst: streaks are noise along the direction around the burst point, so there is no angle seam
  float bend = r * 0.35 * sin(t * 0.07 + 1.0);
  vec2 cd = nbRot(bend) * dir;
  float s1 = noise(cd * 4.5 + vec2(t * 0.04, -t * 0.03));
  float s2 = noise(cd * 12.0 + vec2(-t * 0.06, t * 0.05) + 7.0);
  float s3 = noise(cd * 26.0 + vec2(t * 0.05, t * 0.02) + 3.0);
  float lenVar = 0.55 + 0.9 * noise(cd * 6.0 + 11.0);
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  float len = (0.3 + 0.45 * uBass + 0.08 * (0.5 + 0.5 * cos(6.2832 * ph))) * lenVar; // the fan breathes smoothly with the beat
  float fan = mix(0.22, 1.0, smoothstep(-0.6, 0.35, dir.y));      // mostly upward, some light falls below: no flat edge
  float radial = (1.0 - exp(-r * 14.0)) * exp(-r / len);
  float s33 = s3 * s3 * s3;
  float streak = (s1 * s1 + s2 * s2 * s2 * 0.7 + s33 * s33 * 0.35) * radial * fan;
  // mid swings part of the fan from magenta toward blue
  float swing = smoothstep(0.15, 0.95, uMid) * smoothstep(0.2, 0.8, noise(cd * 2.0 + t * 0.03));
  vec3 hueA = mix(vec3(0.78, 0.3, 0.7), vec3(0.18, 0.48, 1.0), swing);
  vec3 sc = mix(vec3(0.43, 0.24, 0.55), hueA, smoothstep(0.05, 0.4, streak));
  sc = mix(sc, vec3(0.95, 0.78, 0.93), smoothstep(0.45, 1.1, streak));
  col += sc * streak * 1.35;
  col += vec3(0.1, 0.3, 0.62) * smoothstep(0.55, 0.9, dust) * smoothstep(0.1, 0.6, r) * 0.22; // cool blue dust catching the light away from the burst
  // soft glow under the fan and a hot core
  col += vec3(0.68, 0.33, 0.67) * exp(-r * 3.0) * fan * (0.25 + 0.25 * uBass);
  col += vec3(1.0, 0.85, 0.97) * (exp(-r * 22.0) * 0.75 + // steady: the core never pulses
                                   exp(-r * r * 4000.0) * 0.8);

  // stars streaming outward from the burst point: 3 zooming hashed layers, faded in and out
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float z = fract(t * 0.05 + fi / 3.0);
    float scale = mix(16.0, 1.5, z);
    vec2 q = d * scale + vec2(fi * 17.3, fi * 5.1);
    vec2 c = floor(q);
    float h = hash(c + fi * 31.0);
    if (h > 0.8 - 0.12 * uHigh) {
      vec2 jp = (vec2(hash(c + 1.7), hash(c + 4.3)) - 0.5) * 0.6;
      float dd = length(fract(q) - 0.5 - jp);
      float fade = smoothstep(0.0, 0.35, z) * smoothstep(1.0, 0.75, z);
      float tw = 1.0 + 0.8 * uHigh * sin(t * 9.0 + h * 70.0);
      col += vec3(1.0, 0.95, 1.0) * smoothstep(0.07, 0.0, dd) * fade * tw * 1.4;
    }
  }
  // fixed far stars
  vec2 fc = floor(p * 160.0);
  float fh = hash(fc + 5.0);
  col += vec3(0.9, 0.88, 1.0) * step(0.985, fh) * smoothstep(0.35, 0.0, length(fract(p * 160.0) - 0.5)) * (0.5 + 0.4 * sin(t * 3.0 + fh * 90.0) * uHigh);

  float m = max(max(col.r, col.g), col.b);
  if (m > 0.85) col *= (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m; // roll off highlights, keep the hue
  gl_FragColor = vec4(col, 1.0);
}
` };
