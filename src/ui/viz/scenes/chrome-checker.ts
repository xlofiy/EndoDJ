import type { Scene } from '../scene';
/** Chrome Plaza: chrome and candy-gloss primitives on an infinite aqua/white checkerboard, Bryce sun halo and lens flare */
export const CHROME_CHECKER: Scene = { id: 'checker', name: 'Chrome Plaza', glsl: `
mat2 cpRot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float cpTorus(vec3 p, vec2 t) { return length(vec2(length(p.xz) - t.x, p.y)) - t.y; }
/* cone standing on the floor: base radius r at y = 0, apex at y = h */
float cpCone(vec3 p, float h, float r) {
  vec2 q = vec2(length(p.xz), p.y);
  float side = (q.x * h + (q.y - h) * r) / sqrt(h * h + r * r);
  return max(side, -q.y);
}
/* rounded cylinder standing on the floor */
float cpPillar(vec3 p, float r, float h) {
  vec2 d = vec2(length(p.xz) - r + 0.08, abs(p.y - h * 0.5) - h * 0.5 + 0.08);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - 0.08;
}

vec3 cpBigC, cpGreenC, cpTopC, cpRingC;
float cpBigR, cpGreenR, cpSw;
mat2 cpTorRot, cpRingRot;
vec3 cpFill; // a key light from behind the camera, as in every 90s studio render
const vec3 cpBoundC = vec3(0.0, 2.2, 0.0);
const float cpBoundR2 = 34.0;

void cpSetup() {
  float t = uTime;
  cpSw = (0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0))); // a slow swell, half a beat wide (continuous, also in Calm mode)
  cpBigR = 1.5 + 0.05 * cpSw + 0.15 * uBass;
  cpBigC = vec3(0.0, cpBigR + 0.1 + 0.25 * (0.5 + 0.5 * sin(t * 0.9)), 0.0);
  cpGreenR = 0.62 + 0.03 * cpSw;
  cpGreenC = vec3(2.3, cpGreenR + 0.45 * abs(sin(t * 1.4)), 2.4); // a bouncing ball
  cpTopC = vec3(-1.9, 3.78 + 0.15 * sin(t * 1.1), -3.2);
  cpRingC = vec3(0.0, 4.5 + 0.2 * sin(t * 0.7), 0.0);
  cpTorRot = cpRot(t * 0.9 + uBass * 0.15); // uBass varies per frame: a small nudge only, never a speed
  cpRingRot = cpRot(0.3 * sin(t * 0.4));
}

/* x: distance, y: material (1 chrome, 2 candy pink, 3 lemon, 4 white, 5 green) */
vec2 cpMap(vec3 p) {
  vec2 r = vec2(length(p - cpBigC) - cpBigR, 1.0);
  vec3 q = p - vec3(3.3, 1.75, -0.6);
  q.xz = cpTorRot * q.xz;
  float d = cpTorus(q.xzy, vec2(1.15, 0.3 + 0.1 * uBass));
  if (d < r.x) r = vec2(d, 2.0);
  d = cpCone(p - vec3(-3.1, 0.0, 1.3), 2.6, 1.05);
  if (d < r.x) r = vec2(d, 3.0);
  d = cpPillar(p - vec3(-1.9, 0.0, -3.2), 0.55, 3.1);
  if (d < r.x) r = vec2(d, 4.0);
  d = length(p - cpTopC) - 0.62;
  if (d < r.x) r = vec2(d, 1.0);
  d = length(p - cpGreenC) - cpGreenR;
  if (d < r.x) r = vec2(d, 5.0);
  q = p - cpRingC;
  q.xy = cpRingRot * q.xy;
  d = cpTorus(q, vec2(2.3, 0.13));
  if (d < r.x) r = vec2(d, 1.0);
  return r;
}
vec3 cpNormal(vec3 p) {
  const vec2 e = vec2(0.002, -0.002);
  return normalize(e.xyy * cpMap(p + e.xyy).x + e.yyx * cpMap(p + e.yyx).x + e.yxy * cpMap(p + e.yxy).x + e.xxx * cpMap(p + e.xxx).x);
}
/* the ray's span inside the bounding sphere around all objects (x > y: miss) */
vec2 cpBound(vec3 ro, vec3 rd) {
  vec3 oc = ro - cpBoundC;
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + cpBoundR2;
  if (h < 0.0) return vec2(1.0, 0.0);
  h = sqrt(h);
  return vec2(max(-b - h, 0.0), -b + h);
}
vec2 cpMarch(vec3 ro, vec3 rd, int steps) {
  vec2 span = cpBound(ro, rd);
  float t = span.x;
  for (int i = 0; i < 64; i++) {
    if (i >= steps || t > span.y) break;
    vec2 m = cpMap(ro + rd * t);
    if (m.x < 0.0008 * t + 0.0005) return vec2(t, m.y);
    t += m.x;
  }
  return vec2(-1.0);
}
float cpShadow(vec3 ro) {
  vec3 rd = sunDir();
  vec2 span = cpBound(ro, rd);
  if (span.x > span.y) return 1.0;
  float res = 1.0, t = max(span.x, 0.02);
  for (int i = 0; i < 16; i++) {
    float h = cpMap(ro + rd * t).x;
    res = min(res, 18.0 * h / t);
    if (res < 0.001) break;
    t += clamp(h, 0.06, 1.0);
    if (t > span.y) break;
  }
  return smoothstep(0.0, 1.0, res);
}

vec3 cpSky(vec3 ro, vec3 rd) {
  float s = max(dot(rd, sunDir()), 0.0);
  // a crisp warm disc instead of the shared 5x one, which blew a wide flat patch out under the halo
  vec3 col = clouds(ro, rd, aeroSky(rd, 0.0) + vec3(0.42, 0.2, 0.0) * smoothstep(0.9984, 0.9991, s));
  float ang = acos(min(s, 1.0));
  col += vec3(1.0, 0.95, 0.85) * (pow(s, 10.0) * 0.06 + pow(s, 80.0) * 0.2) * 1.1; // big Bryce halo (steady: it is the sun)
  col += vec3(0.9, 0.95, 1.0) * exp(-pow((ang - 0.36) * 22.0, 2.0)) * 0.07; // faint 22-degree ring
  return col;
}
/* aqua/white checkerboard, box-filtered so it greys out instead of shimmering at the horizon */
vec3 cpChecker(vec2 p, float w) {
  p /= 1.6;
  w = w / 1.6 + 0.001;
  vec2 s = clamp(0.5 + (abs(fract(p) - 0.5) - 0.25) / w, 0.0, 1.0);
  float c = s.x * s.y + (1.0 - s.x) * (1.0 - s.y);
  c = mix(c, 0.5, smoothstep(0.25, 0.8, w));
  return mix(vec3(0.0, 0.62, 0.84), vec3(0.97, 0.99, 1.0), c);
}
const vec3 cpHaze = vec3(0.78, 0.92, 1.0);
vec3 cpMatCol(float m) {
  if (m < 2.5) return vec3(1.0, 0.22, 0.55);
  if (m < 3.5) return vec3(1.0, 0.78, 0.08);
  if (m < 4.5) return vec3(0.95, 0.97, 1.0);
  return vec3(0.25, 0.8, 0.2);
}
/* plain lighting for things seen in reflections (no further bounce) */
vec3 cpShadeFlat(vec3 p, vec3 n, float m) {
  vec3 r = vec3(0.0);
  if (m < 1.5) {
    vec3 rr = reflect(normalize(p - cpBigC), n);
    return mix(cpSky(p, rr), vec3(0.4, 0.75, 0.9), step(rr.y, 0.0)) * 0.9;
  }
  float dif = max(dot(n, sunDir()), 0.0) + 0.6 * max(dot(n, cpFill), 0.0);
  return cpMatCol(m) * (0.25 + 0.8 * dif) + vec3(0.05, 0.08, 0.12);
}
vec3 cpFloorFlat(vec3 p, float t) {
  vec3 c = cpChecker(p.xz, 0.05 + t * 0.03) * 0.95;
  return mix(c, cpHaze, 1.0 - exp(-t * 0.02));
}
/* what a reflected ray sees: an object, the floor or the sky */
vec3 cpTrace2(vec3 ro, vec3 rd) {
  vec2 h = cpMarch(ro, rd, 24);
  float tF = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  if (h.x > 0.0 && h.x < tF) { vec3 p = ro + rd * h.x; return cpShadeFlat(p, cpNormal(p), h.y); }
  if (tF < 1e8) return cpFloorFlat(ro + rd * tF, tF);
  return cpSky(ro, rd);
}

float cpHex(vec2 p, float r) { p = abs(p); return max(dot(p, vec2(0.866, 0.5)), p.y) - r; }

vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  cpSetup();
  vec2 q = uv();
  // slow drift around the plaza, keeping the sun in the upper corner of the frame
  float az = 0.36 + 0.14 * sin(uTime * 0.05);
  vec2 sh = normalize(sunDir().xz);
  vec2 fh = cpRot(az) * sh;
  vec3 ta = vec3(0.3, 2.0, 0.0);
  vec3 ro = ta - vec3(fh.x, 0.0, fh.y) * (12.5 + 1.5 * sin(uTime * 0.07)) + vec3(0.0, -0.6 + 0.3 * sin(uTime * 0.11), 0.0);
  cpFill = normalize(vec3(-fh.x, 0.9, -fh.y) + vec3(fh.y, 0.0, -fh.x) * 0.5);
  mat3 cam = lookAt(ro, ta + vec3(0.0, 0.4, 0.0));
  const float focal = 1.35;
  vec3 rd = cam * normalize(vec3(q, focal));

  vec3 col;
  float tF = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec2 h = cpMarch(ro, rd, 48);
  if (h.x > 0.0 && h.x < tF) {
    vec3 p = ro + rd * h.x;
    vec3 n = cpNormal(p);
    vec3 r = reflect(rd, n);
    vec3 refl = cpTrace2(p + n * 0.01, r);
    float sha = cpShadow(p + n * 0.01);
    float spec = pow(max(dot(r, sunDir()), 0.0), 90.0) * sha;
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    if (h.y < 1.5) {
      col = refl * vec3(0.92, 0.96, 1.0) + spec * 4.0; // perfect chrome
    } else {
      float dif = max(dot(n, sunDir()), 0.0) * sha + 0.7 * max(dot(n, cpFill), 0.0);
      vec3 base = cpMatCol(h.y);
      col = base * (0.2 + 0.85 * dif) + vec3(0.04, 0.07, 0.12) * (0.5 + 0.5 * n.y);
      float gloss = h.y > 3.5 && h.y < 4.5 ? 0.04 : 0.1; // the white pillar is satin
      col = mix(col, refl, gloss + 0.5 * fres) + spec * 3.0 + pow(max(dot(r, cpFill), 0.0), 60.0) * 0.9; // candy gloss
    }
    col = mix(col, cpHaze, 1.0 - exp(-h.x * 0.012));
  } else if (tF < 1e8) {
    vec3 p = ro + rd * tF;
    vec3 base = cpChecker(p.xz, tF * 1.4 / (uRes.y * focal) / max(-rd.y, 0.02));
    float sha = length(p.xz) < 16.0 ? cpShadow(p + vec3(0.0, 0.001, 0.0)) : 1.0;
    // contact darkening right under the objects
    float ao = clamp(0.5 + 0.5 * cpMap(p + vec3(0.0, 0.5, 0.0)).x / 0.5, 0.0, 1.0);
    base *= (0.45 + 0.6 * sha) * (0.55 + 0.45 * ao);
    vec3 r = vec3(rd.x, -rd.y, rd.z);
    float fres = 0.1 + 0.6 * pow(1.0 - (-rd.y), 6.0);
    vec3 refl;
    vec2 hr = cpMarch(p, r, 24);
    if (hr.x > 0.0) { vec3 pr = p + r * hr.x; refl = cpShadeFlat(pr, cpNormal(pr), hr.y); }
    else refl = cpSky(p, r);
    col = mix(base, refl, fres);
    col = mix(col, cpHaze, 1.0 - exp(-tF * 0.022));
  } else {
    col = cpSky(ro, rd);
  }

  // lens flare: hexagon ghosts on the line from the sun through the centre
  vec3 cs = transpose3(cam) * sunDir();
  if (cs.z > 0.0) {
    vec2 sp = cs.xy / cs.z * focal;
    float fade = smoothstep(1.4, 0.4, length(sp)) * 0.9; // steady: it is the sun
    for (int k = 0; k < 5; k++) {
      float fk = float(k);
      vec2 gp = sp * (0.55 - fk * 0.42);
      float rad = 0.025 + 0.022 * mod(fk * 3.0, 5.0);
      float hx = cpHex(q - gp, rad);
      float g = smoothstep(0.012, 0.0, hx) * 0.6 + smoothstep(0.008, 0.0, abs(hx)) * 0.6; // filled ghost with a brighter rim
      col += mix(vec3(0.4, 0.9, 1.0), hue2rgb(0.35 + fk * 0.17), 0.5) * g * 0.22 * fade;
    }
    vec2 dq = q - sp;
    col += vec3(1.0, 0.95, 0.85) * exp(-abs(dq.y) * 90.0) * exp(-abs(dq.x) * 3.0) * 0.25 * fade; // streak
  }
  // a touch of over-saturation (cfRoll below keeps highlights off 255)
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(vec3(l), col, 1.15);
  col *= 1.0 + cpSw * 0.025;
  gl_FragColor = vec4(cfRoll(col), 1.0);
}
` };
