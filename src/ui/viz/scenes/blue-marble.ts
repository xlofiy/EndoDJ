import type { Scene } from '../scene';

/** Blue Marble: a glossy toy Earth floating in black space, cyan atmosphere rim, swirling clouds, city lights on the night side, a small orbiting moon */
export const BLUE_MARBLE: Scene = { id: 'earth', name: 'Blue Marble', glsl: `
float bmH3(vec3 p) { return hash(p.xy + p.z * vec2(37.17, 11.43)); }
float bmNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(1.0, 0.0);
  return mix(mix(mix(bmH3(i), bmH3(i + e.xyy), f.x), mix(bmH3(i + e.yxy), bmH3(i + e.xxy), f.x), f.y),
             mix(mix(bmH3(i + e.yyx), bmH3(i + e.xyx), f.x), mix(bmH3(i + e.yxx), bmH3(i + e.xxx), f.x), f.y), f.z);
}
float bmFbm(vec3 p, int oct) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { if (i >= oct) break; v += a * bmNoise(p); p = p * 2.07 + vec3(1.3, 7.1, 4.2); a *= 0.5; }
  return v;
}
/* near and far hits of a sphere, (-1,-1) when missed */
vec2 bmSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
vec3 bmRotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }

void main() {
  vec2 p = uv();
  float t = uTime;
  // slow orbit at a fixed 3.4 R: nothing (atmosphere 1.10 R, moon out to 2.0 R) ever comes near the camera
  float az = t * 6.2831853 / 90.0, el = 0.17 * sin(t * 0.05);
  vec3 ro = 3.4 * vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az));
  mat3 cam = lookAt(ro, vec3(0.0));
  vec2 off = vec2(0.2, 0.02); // the disc sits slightly left of centre
  vec3 rd = normalize(cam * vec3(p + off, 1.05));
  vec3 L = normalize(-cam[2] * 0.55 - cam[0] * 0.75 + cam[1] * 0.35); // sun: upper left, a little in front

  // space: navy gradient and a hashed starfield fixed on the sky
  vec3 col = mix(vec3(0.012, 0.024, 0.06), vec3(0.047, 0.086, 0.18), 0.35 + 0.35 * rd.y);
  vec2 sc = vec2(atan(rd.z, rd.x), asin(clamp(rd.y, -1.0, 1.0))) * 90.0;
  vec2 cell = floor(sc), f = fract(sc) - 0.5;
  float sh = hash(cell);
  if (sh > 0.88) {
    vec2 jit = vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5;
    float d = length(f - jit * 0.6);
    float tw = 1.0 + uHigh * 0.9 * sin(t * (5.0 + sh * 9.0) + sh * 60.0);
    col += vec3(0.85, 0.92, 1.0) * smoothstep(0.16, 0.0, d) * (sh - 0.88) * 8.0 * tw;
  }

  // moon: 0.2 R on an inclined 1.8 R orbit
  float ma = t * 0.11 + 1.0;
  vec3 mc = 1.8 * vec3(cos(ma), sin(ma) * 0.5, sin(ma) * 0.866);
  vec2 hm = bmSphere(ro, rd, mc, 0.2);
  float tc = dot(-ro, rd);         // ray parameter of the closest approach to the planet centre
  vec3 cpt = ro + rd * tc;
  float dmin = length(cpt);
  vec3 moonCol = vec3(0.0);
  if (hm.x > 0.0) {
    vec3 nm = (ro + rd * hm.x - mc) / 0.2;
    float cr = bmFbm(nm * 3.0, 3);
    vec3 alb = mix(vec3(0.55, 0.57, 0.62), vec3(0.85, 0.86, 0.9), smoothstep(0.35, 0.65, cr));
    float dl = max(dot(nm, L), 0.0);
    moonCol = alb * (dl * 1.0 + vec3(0.16, 0.19, 0.25)) + vec3(0.7, 0.85, 1.0) * pow(1.0 - clamp(dot(nm, -rd), 0.0, 1.0), 3.0) * 0.25;
    if (hm.x > tc) col = moonCol; // behind the planet: the planet and halo draw over it
  }

  float swell = clamp(uBass * 0.7 + uPulse * 0.3, 0.0, 1.0);
  float shell = 1.06 + 0.04 * swell;
  float rimI = 1.0 + uBass;
  vec2 hp = bmSphere(ro, rd, vec3(0.0), 1.0);
  if (hp.x > 0.0) {
    vec3 n = normalize(ro + rd * hp.x);
    vec3 q = bmRotY(n, t * 0.025);
    q = vec3(q.x, q.y * 0.92 + q.z * 0.39, q.z * 0.92 - q.y * 0.39); // axial tilt
    float h = bmFbm(q * 1.7 + vec3(4.0), 5);
    float land = smoothstep(0.555, 0.57, h);
    float shallow = smoothstep(0.5, 0.56, h) * (1.0 - land);
    float lat = abs(q.y);
    vec3 ocean = mix(vec3(0.04, 0.1, 0.27), vec3(0.1, 0.3, 0.56), smoothstep(0.3, 0.52, h));
    ocean = mix(ocean, vec3(0.25, 0.62, 0.82), shallow * shallow * 0.6);
    float dry = smoothstep(0.4, 0.7, bmNoise(q * 4.0 + 2.0)) * smoothstep(0.75, 0.25, abs(lat - 0.35) * 2.5);
    vec3 ground = mix(vec3(0.36, 0.56, 0.28), vec3(0.69, 0.59, 0.25), dry);
    ground *= 0.85 + 0.3 * bmNoise(q * 14.0);
    float ice = smoothstep(0.8, 0.88, lat + 0.06 * bmNoise(q * 7.0));
    vec3 alb = mix(mix(ocean, ground, land), vec3(0.93, 0.96, 1.0), ice);

    // clouds: a warped, faster spinning layer; mid pushes them along and thickens them (no t * uniform: it would jump)
    vec3 cq = bmRotY(q, t * 0.015 + 0.12 * uMid);
    cq += 0.1 * sin(cq.yzx * 7.0 + vec3(0.0, 1.7, 3.1) + t * 0.04);
    float cv = bmFbm(cq * 3.4, 5);
    float cover = smoothstep(0.5 - 0.06 * uMid, 0.64, cv) * (0.75 + 0.25 * smoothstep(0.3, 0.6, bmNoise(cq * 1.3)));

    float dif = dot(n, L);
    float dl = clamp(dif * 0.95 + 0.05, 0.0, 1.0);
    col = alb * dl;
    vec3 hv = normalize(L - rd);
    float nh = max(dot(n, hv), 0.0);
    float wet = (1.0 - land) * (1.0 - ice) * (1.0 - cover);
    float glint = step(0.96, hash(floor(gl_FragCoord.xy * 0.5) + mod(floor(t * 10.0), 97.0) * 0.37)) * uHigh;
    col += vec3(1.0) * (pow(nh, 90.0) * (1.6 + 1.5 * uPulse) + pow(nh, 14.0) * 0.18 + glint * pow(nh, 18.0) * 1.5) * wet * step(0.0, dif);
    col = mix(col, vec3(0.96, 0.97, 1.0) * (dl * 1.05 + 0.025), cover * 0.95);

    // city lights on the night side, flashing on the beat
    float night = smoothstep(0.05, -0.2, dif);
    vec3 cc = q * 110.0;
    float city = land * (1.0 - ice) * step(0.7, bmH3(floor(cc))) * smoothstep(0.45, 0.15, length(fract(cc) - 0.5)) * smoothstep(0.4, 0.7, bmNoise(q * 9.0));
    col += vec3(1.0, 0.77, 0.42) * city * night * (1.0 - cover * 0.8) * (1.4 + 2.2 * uPulse);

    // glossy toy coat: a crisp studio highlight and a cool Fresnel sheen
    float vn = clamp(dot(n, -rd), 0.0, 1.0);
    vec3 rf = reflect(rd, n);
    col += vec3(1.0) * pow(max(dot(rf, L), 0.0), 400.0) * (2.0 + 2.0 * uPulse);
    col += vec3(0.75, 0.88, 1.0) * pow(1.0 - vn, 4.0) * 0.12 * smoothstep(-0.3, 0.3, dif);
    // atmosphere seen through the limb
    col += vec3(0.5, 0.85, 1.0) * pow(1.0 - vn, 3.0) * (0.15 + 0.85 * dl) * 0.6 * rimI;
  } else if (tc > 0.0 && dmin < shell + 0.06) {
    // halo outside the disc, from the closest-approach distance (closed form, no march)
    float a = clamp(1.0 - (dmin - 1.0) / (shell - 1.0 + 0.04), 0.0, 1.0);
    float side = 0.08 + 0.92 * smoothstep(-0.4, 0.7, dot(cpt / dmin, L));
    col += vec3(0.5, 0.85, 1.0) * (a * a * a * 0.8 + a * 0.12) * side * rimI;
  }
  if (hm.x > 0.0 && hm.x < tc && (hp.x < 0.0 || hm.x < hp.x)) col = moonCol;

  // beat: a thin cyan ring leaves the limb, on the screen
  float rr = length(p + off);
  float R = 0.33 + (1.0 - uPulse) * 0.32;
  float e1 = (rr - R) / 0.005, e2 = (rr - R) / 0.03;
  col += vec3(0.5, 0.88, 1.0) * (exp(-e1 * e1) * 0.8 + exp(-e2 * e2) * 0.15) * uPulse * smoothstep(0.32, 0.34, rr);

  float m = max(max(col.r, col.g), col.b);
  if (m > 0.85) col *= (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m; // roll off highlights, keep the hue
  gl_FragColor = vec4(col, 1.0);
}
` };
