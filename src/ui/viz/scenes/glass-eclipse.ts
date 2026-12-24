import type { Scene } from '../scene';

/** Glass Eclipse: one giant obsidian-glass sphere eclipses a white light; corona crescent, light shafts on graphite, coloured glow inside */
export const GLASS_ECLIPSE: Scene = { id: 'eclipse', name: 'Glass Eclipse', glsl: `
/* studio reflections: a graphite room with a big softbox up right and a thin strip light on the right */
vec3 geEnv(vec3 r) {
  vec3 col = mix(vec3(0.03, 0.035, 0.045), vec3(0.2, 0.22, 0.26), smoothstep(-0.6, 0.8, r.y));
  vec3 k = normalize(vec3(0.55, 0.75, 0.45));
  vec3 kx = normalize(cross(k, vec3(0.0, 1.0, 0.0))), ky = cross(kx, k);
  vec2 w = vec2(dot(r, kx), dot(r, ky));   // a rounded rectangular softbox, the studio window seen in the glass
  float box = smoothstep(0.62, 0.5, abs(w.x)) * smoothstep(0.42, 0.32, abs(w.y)) * step(0.0, dot(r, k));
  col += vec3(0.95, 0.97, 1.0) * (box * (0.75 + 0.6 * w.y) + exp(-(1.0 - dot(r, k)) * 6.0) * 0.12);
  vec3 s = normalize(vec3(-0.75, -0.35, 0.55));   // a tall cyan strip light, low left
  vec3 sx = normalize(cross(s, vec3(0.0, 1.0, 0.0))), sy = cross(sx, s);
  float strip = smoothstep(0.12, 0.06, abs(dot(r, sx))) * smoothstep(0.7, 0.5, abs(dot(r, sy))) * step(0.0, dot(r, s));
  col += vec3(0.62, 0.9, 1.0) * strip * 0.45;
  return col;
}

void main() {
  vec2 p = uv();
  float t = uTime;
  // camera: slow push-in (2.6 to 3.0 from the centre) and a +-8 degree yaw arc; the sphere is at most 1.03
  float dist = 2.8 + 0.2 * sin(t * 0.06);
  float yaw = 0.14 * sin(t * 6.2831853 / 80.0);
  vec3 ro = dist * normalize(vec3(sin(yaw), 0.1, cos(yaw)));
  mat3 cam = lookAt(ro, vec3(0.0));
  vec2 C = vec2(0.6, -0.42);             // where the sphere centre lands on screen (off-axis lens)
  vec3 rd = normalize(cam * vec3(p - C, 1.9));
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  float R = 1.0 + 0.03 * clamp(uBass * 0.6 + 0.4 * (0.5 + 0.5 * cos(6.2832 * ph)), 0.0, 1.0); // a smooth breath that peaks on the beat
  vec3 Lb = normalize(vec3(-0.4, 0.5, -1.0));   // the eclipsed light, behind the sphere, upper left
  vec2 v = p - C;
  float rr = length(v);
  float ang = atan(v.y, v.x);
  float ang0 = 2.25;                    // screen angle of the bright limb (upper left)
  float da = ang - ang0;
  da = mod(da + 3.14159265, 6.2831853) - 3.14159265;
  float facing = max(cos(da), 0.0);

  // backdrop: graphite gradient, brighter toward the light, faint brushed lines
  vec3 col = mix(vec3(0.075, 0.09, 0.118), vec3(0.2, 0.23, 0.29), smoothstep(-0.7, 0.6, p.y - p.x * 0.35));
  col += vec3(0.34, 0.36, 0.4) * exp(-length(p - vec2(-0.2, 0.45)) * 2.2) * 0.35;
  col *= 0.985 + 0.03 * noise(vec2(p.y * 260.0, p.x * 3.0));

  // light shafts fanning out from behind the limb
  vec2 vd = v / max(rr, 1e-4); // noise on the direction, not the angle: no atan seam
  float sh = pow(noise(vd * 5.0 + vec2(t * 0.05, 0.0)), 2.0) * 0.9 + pow(noise(vd * 14.0 + vec2(4.0, -t * 0.04)), 3.0) * 0.5;
  float slen = 0.35 + 0.65 * uBass;
  float shaft = sh * pow(facing, 2.5) * exp(-max(rr - 0.7, 0.0) / slen) * smoothstep(0.6, 0.75, rr);
  col += vec3(0.72, 0.78, 0.86) * shaft * 0.65; // steady: the eclipsed light never pulses

  float b = dot(ro, rd);
  float tc = -b;
  vec3 cpt = ro + rd * tc;
  float dmin = length(cpt);
  float h = b * b - dot(ro, ro) + R * R;
  float coronaGain = 1.0; // steady: the eclipsed light never pulses (the shafts above reach further with the bass instead)
  if (h > 0.0) {
    float th = -b - sqrt(h);
    vec3 pos = ro + rd * th;
    vec3 n = pos / R;
    float vn = clamp(dot(n, -rd), 0.0, 1.0);
    vec3 rf = reflect(rd, n);
    float fres = 0.06 + 0.94 * pow(1.0 - vn, 5.0);
    // inside: four soft coloured lobes turning slowly, seen along the refracted ray (closed form)
    vec3 rr2 = refract(rd, n, 0.67);
    float chord = -2.0 * dot(pos, rr2);
    float spin = t * 0.12 + 0.4 * uMid;
    vec3 glow = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float a = spin + fi * 1.5708;
      vec3 c = vec3(cos(a) * 0.6, (fi - 1.5) * 0.22 + 0.12 * sin(t * 0.2 + fi), sin(a) * 0.6);
      float s = clamp(dot(c - pos, rr2), 0.0, chord);
      float dd = length(pos + rr2 * s - c);
      vec3 lc = fi < 0.5 ? vec3(1.0, 0.48, 0.18) : fi < 1.5 ? vec3(0.25, 0.82, 0.42) : fi < 2.5 ? vec3(0.18, 0.55, 1.0) : vec3(1.0, 0.82, 0.23);
      glow += lc * exp(-dd * dd * 22.0);
    }
    col = vec3(0.01, 0.014, 0.026) + glow * (0.2 + 0.2 * uMid) * (1.0 - fres) * smoothstep(0.0, 0.6, vn);
    col += geEnv(rf) * (0.16 + 0.84 * fres);
    col += vec3(1.0) * pow(max(dot(rf, normalize(vec3(0.55, 0.75, 0.45))), 0.0), 300.0) * 1.5;
    // backlit crescent just inside the limb
    float limb = pow(1.0 - vn, 7.0);
    col += vec3(0.85, 0.95, 1.0) * limb * pow(facing, 3.0) * 1.1 * coronaGain;
    col += vec3(0.62, 0.9, 1.0) * pow(1.0 - vn, 3.0) * 0.12;
  } else if (tc > 0.0) {
    // corona outside the limb: thin and hot on the light side, a faint cyan halo all round
    float e = dmin - R;
    col += vec3(0.95, 0.97, 1.0) * pow(facing, 3.0) * (exp(-e * 60.0) * 1.4 + exp(-e * 9.0) * 0.35) * coronaGain;
    col += vec3(0.62, 0.9, 1.0) * exp(-e * 25.0) * 0.12;
  }

  // dust motes catching the light, drifting up and to the left
  vec2 mq = (p + vec2(t * 0.012, -t * 0.008)) * 14.0;
  vec2 mc = floor(mq);
  float mh = hash(mc);
  if (mh > 0.9 - 0.08 * uHigh) {
    vec2 jp = (vec2(hash(mc + 2.3), hash(mc + 6.1)) - 0.5) * 0.6;
    float md = length(fract(mq) - 0.5 - jp);
    float size = 0.05 + 0.08 * hash(mc + 9.4);
    float lit = 0.25 + 0.75 * exp(-length(p - vec2(-0.1, 0.25)) * 1.5);
    col += vec3(0.85, 0.93, 1.0) * smoothstep(size, size * 0.3, md) * lit * (0.25 + 0.6 * uHigh) * (0.6 + 0.4 * sin(t * 2.0 + mh * 40.0));
  }

  col *= 1.0 - 0.25 * dot(p * 0.9, p * 0.9); // vignette
  float m = max(max(col.r, col.g), col.b);
  if (m > 0.85) col *= (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m; // roll off highlights, keep the hue
  gl_FragColor = vec4(col, 1.0);
}
` };
