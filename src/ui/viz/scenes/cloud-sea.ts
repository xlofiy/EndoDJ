import type { Scene } from '../scene';

/**
 * Cloud Sea: gliding over a sunlit sea of cumulus tops towards a huge pale ringed planet low in a bright
 * blue sky, chrome spheres floating above the clouds. The lens cycles: skimming the tops with a wide lens,
 * a long telephoto on the planet, and a high look down that tilts up to the horizon.
 */
export const CLOUD_SEA: Scene = { id: 'cloudsea', name: 'Cloud Sea', glsl: `
const float CS_TOP = 10.0; // no cloud top is higher: the march starts where the ray crosses it
const float CS_CELL = 28.0;
float csClock() {
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0);
  return (uBeat == 0.0 && uPulse < 0.001) ? uTime * 2.0 : uBeat + ph;
}
/* 2 octaves: cheap cirrus */
float csFbm2(vec2 p) { return 0.5 * noise(p) + 0.25 * noise(p * 2.03 + vec2(1.7, 9.2)); }
/* the cloud tops: billow noise (|2n - 1|) gives round domes with creases between them */
float csH(vec2 p) {
  p += vec2(0.0, mod(uTime, 2000.0) * 0.12);
  float n1 = 2.0 * noise(p * 0.03) - 1.0, n2 = 2.0 * noise(p * 0.085 + 3.1) - 1.0;
  return 7.0 * sqrt(n1 * n1 + 0.01) + 3.0 * sqrt(n2 * n2 + 0.02); // soft creases
}
/* shading height: one more, smaller layer of puffs */
float csHs(vec2 p) { float n = 2.0 * noise(p * 0.22 + 7.7) - 1.0; return csH(p) + 1.0 * sqrt(n * n + 0.03); }
float csPathX(float z) { return 14.0 * sin(z * 0.006); }
vec3 csPlanetDir() { return normalize(vec3(0.42, 0.12, 1.0)); }
/* the planet and its ring, far away: rgb, coverage */
vec4 csPlanet(vec3 rd) {
  vec3 C = csPlanetDir() * 1000.0;
  float R = 190.0;
  vec3 N = normalize(vec3(-0.25, 1.0, -0.35)); // ring plane normal
  float b = dot(C, rd), h = b * b - dot(C, C) + R * R;
  float tp = h > 0.0 ? b - sqrt(h) : 1e9;
  vec4 res = vec4(0.0);
  if (tp < 1e8) {
    vec3 n = (rd * tp - C) / R;
    vec3 L = sunDir();
    float lat = dot(n, N);
    vec3 band = mix(vec3(1.0, 0.95, 0.84), vec3(0.96, 0.84, 0.74), 0.5 + 0.5 * sin(lat * 14.0 + sin(lat * 5.0) * 1.5));
    float dif = smoothstep(-0.25, 0.6, dot(n, L));
    vec3 col = band * (0.78 + 0.3 * dif);
    float rim = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
    col = mix(col, vec3(0.75, 0.88, 1.0), rim * 0.6);
    res = vec4(col, 1.0);
  }
  float dn = dot(rd, N);
  if (abs(dn) > 1e-4) {
    float tr = dot(C, N) / dn;
    float rr = length(rd * tr - C) / R;
    if (tr > 0.0 && tr < tp && rr > 1.35 && rr < 2.3) {
      float a = smoothstep(1.35, 1.45, rr) * smoothstep(2.3, 2.15, rr) * (0.55 + 0.3 * sin(rr * 40.0)) * (1.0 - 0.6 * smoothstep(1.78, 1.82, rr) * smoothstep(1.9, 1.86, rr));
      res = vec4(mix(res.rgb, vec3(0.98, 0.95, 0.88), a), max(res.a, a));
    }
  }
  return res;
}
/* the haze on the horizon (no planet: it also tints far clouds) */
vec3 csHaze(vec3 rd) {
  return mix(aeroSky(rd), vec3(0.88, 0.95, 1.0), pow(1.0 - abs(rd.y), 10.0) * 0.6);
}
vec3 csSky(vec3 rd) {
  vec3 col = csHaze(rd);
  if (dot(rd, csPlanetDir()) > 0.88) { // the ring reaches 0.45 rad from the centre
    vec4 p = csPlanet(rd);
    col = mix(col, mix(p.rgb, col, 0.18), p.a);
  }
  // thin cirrus high above
  if (rd.y > 0.0) {
    vec2 q = rd.xz / (rd.y + 0.15) * vec2(0.6, 2.4) + vec2(0.0, uTime * 0.01);
    col = mix(col, vec3(1.0), smoothstep(0.4, 0.65, csFbm2(q)) * 0.45 * smoothstep(0.0, 0.25, rd.y));
  }
  return col;
}
/* what chrome sees below the horizon: soft cloud tops */
vec3 csCloudFar(vec3 rd) {
  return mix(vec3(0.97, 0.98, 1.0), vec3(0.7, 0.77, 0.9), smoothstep(-0.05, -0.7, rd.y));
}
/* chrome spheres in cells along z, kept off the flight path */
vec4 csBall(float k) {
  float h = hash(vec2(k, 2.7));
  vec4 u = fract(hash(vec2(k, 5.3)) * vec4(1.0, 13.17, 71.31, 243.7) + vec4(0.0, 0.31, 0.57, 0.83)); // one hash, four numbers
  float big = step(0.82, h);
  float r = mix(1.1 + 1.6 * u.x, 11.0, big);
  float side = u.y < 0.5 ? -1.0 : 1.0;
  float z = (k + 0.5) * CS_CELL;
  float x = csPathX(z) + side * (9.0 + r + 18.0 * u.z);
  float y = mix(11.0 + 5.0 * u.w, 4.0, big);
  return vec4(x, y, z, r);
}
vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  vec2 q = uv();
  float bt = csClock();
  float x = fract(bt);
  float swell = sin(x * 3.14159); swell *= swell; // 0 at both ends of the beat

  // framings: 0 skim the tops (wide), 1 telephoto on the planet, 2 high, looking down, tilting up
  float cyc = uTime / 40.0;
  float k = floor(cyc), f = fract(cyc);
  float w = smoothstep(0.7, 1.0, f);
  float ia = mod(k, 3.0), ib = mod(k + 1.0, 3.0);
  // height above the tops, pitch down, focal length
  vec3 A = ia < 0.5 ? vec3(2.2, 0.1, 0.7) : ia < 1.5 ? vec3(6.0, 0.06, 3.3) : vec3(46.0, 2.6 - 2.3 * f, 0.95);
  vec3 B = ib < 0.5 ? vec3(2.2, 0.1, 0.7) : ib < 1.5 ? vec3(6.0, 0.06, 3.3) : vec3(46.0, 2.6, 0.95);
  // climb before pitching down, pitch up before descending: never stare into the tops from close by
  float wh = smoothstep(0.7, 0.9, f), wp = smoothstep(0.8, 1.0, f);
  if (B.x < A.x) { float tmp = wh; wh = wp; wp = tmp; }
  vec3 fr = vec3(mix(A.x, B.x, wh), mix(A.y, B.y, wp), mix(A.z, B.z, w));
  float cz = mod(uTime, 2000.0) * 3.2; // shortcut: jumps once per 2000 s so noise keeps its float precision; fine while scenes rotate
  vec3 ro = vec3(csPathX(cz), 0.0, cz);
  float hc = max(csH(ro.xz), csH(ro.xz + vec2(0.0, 5.0)));
  ro.y = max(hc, 4.0) + fr.x;
  vec3 dir = normalize(csPlanetDir() * vec3(0.7, 1.0, 1.0) - vec3(0.0, fr.y, 0.0));
  float roll = 0.06 * sin(uTime * 0.07) * (1.0 - smoothstep(0.7, 1.5, fr.z));
  q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q;
  vec3 rd = lookAt(ro, ro + dir) * normalize(vec3(q, fr.z));

  // cloud tops: a relaxed heightfield march from where the ray drops under CS_TOP
  float t = rd.y < 0.0 ? max((ro.y - CS_TOP) / -rd.y, 0.0) : 0.0;
  float tmax = 260.0, hit = 0.0;
  if (ro.y > CS_TOP && rd.y >= 0.0) t = tmax;
  float tp = t, dp = -1.0;
  for (int i = 0; i < 17; i++) {
    vec3 p = ro + rd * t;
    float d = p.y - csH(p.xz);
    if (d < 0.02 * (1.0 + t * 0.02)) {
      if (d < 0.0 && dp > 0.0) t = tp + (t - tp) * dp / (dp - d); // stepped under: land on the crossing
      hit = 1.0; break;
    }
    if (t > tmax || (p.y > CS_TOP && rd.y > 0.0)) break;
    if (i == 16 && rd.y < 0.0) hit = 1.0; // out of steps on a downward ray: lost in the far haze anyway
    tp = t; dp = d;
    t += max(d * 1.15, 0.15 + t * 0.04);
  }
  vec3 col;
  if (hit < 0.5) col = csSky(rd);
  else {
    vec3 p = ro + rd * t;
    float e = 0.25 + t * 0.004;
    bool nearT = t < 70.0; // the small puff layer is lost in the haze beyond
    float h0 = nearT ? csHs(p.xz) : csH(p.xz);
    vec3 n = nearT ? normalize(vec3(h0 - csHs(p.xz + vec2(e, 0.0)), e, h0 - csHs(p.xz + vec2(0.0, e))))
                   : normalize(vec3(h0 - csH(p.xz + vec2(e, 0.0)), e, h0 - csH(p.xz + vec2(0.0, e))));
    vec3 L = sunDir();
    float dif = max(dot(n, L), 0.0);
    float lift = smoothstep(1.0, 8.5, h0); // creases between the domes sit in shade
    vec3 cc = mix(vec3(0.62, 0.7, 0.88), vec3(1.0, 0.99, 0.96), (0.35 + 0.65 * dif) * (0.55 + 0.45 * lift));
    cc += vec3(1.0, 0.93, 0.8) * pow(1.0 - max(dot(n, -rd), 0.0), 3.0) * 0.18 * smoothstep(-0.2, 0.5, dot(rd, L)); // silver lining
    // where the deck is thinnest it opens onto the deep blue sea far below
    cc = mix(vec3(0.16, 0.42, 0.68), cc, smoothstep(0.9, 2.2, h0 - 0.6 * noise(p.xz * 0.5)));
    cc = mix(cc, vec3(0.86, 0.92, 1.0), 0.25 * (1.0 - lift));
    col = mix(cc, csHaze(vec3(rd.x, 0.02, rd.z)), smoothstep(40.0, tmax, t));
  }
  // chrome spheres: analytic, a few cells ahead and behind
  float kz = floor(ro.z / CS_CELL);
  float tb = hit > 0.5 ? t : 1e9;
  for (int i = -1; i < 6; i++) {
    vec4 s = csBall(kz + float(i));
    s.y += 0.25 * swell * (1.0 + 0.5 * clamp(uBass, 0.0, 1.0));
    vec3 o = ro - s.xyz;
    float b = dot(o, rd), h = b * b - dot(o, o) + s.w * s.w;
    if (h > 0.0) {
      float ts = -b - sqrt(h);
      if (ts > 0.0 && ts < tb) {
        tb = ts;
        vec3 n = normalize(o + rd * ts);
        vec3 r = reflect(rd, n);
        vec3 env = r.y > -0.02 ? csSky(r) : csCloudFar(r);
        vec3 c = env * vec3(0.9, 0.94, 1.0) + vec3(1.0, 0.96, 0.88) * pow(max(dot(r, sunDir()), 0.0), 120.0) * 1.2;
        c *= 0.88 + 0.12 * max(dot(n, sunDir()), 0.0);
        c += vec3(0.7, 0.9, 1.0) * pow(1.0 - max(dot(n, -rd), 0.0), 4.0) * 0.12; // glassy rim
        col = mix(c, csHaze(vec3(rd.x, 0.02, rd.z)), smoothstep(60.0, 145.0, ts)); // gone before its cell leaves the loop
      }
    }
  }
  col = cfRoll(col);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.2);
  col *= 1.0 - 0.2 * dot(q, q);
  col *= 1.0 + 0.03 * swell;
  gl_FragColor = vec4(cfRoll(col), 1.0);
}
` };
