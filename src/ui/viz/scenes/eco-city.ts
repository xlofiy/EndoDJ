import type { Scene } from '../scene';
/** Eco City: rounded glass towers with roof gardens, wind turbines and a monorail across a calm reflecting lake */
export const ECO_CITY: Scene = { id: 'ecocity', name: 'Eco City', glsl: `
/* the scene is built looking down local +z; ecToW turns local directions into world ones for the sky */
const float ecYaw = 2.3;
mat2 ecRot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 ecToW(vec3 d) { d.xz = ecRot(ecYaw) * d.xz; return d; }
vec3 ecToL(vec3 d) { d.xz = ecRot(-ecYaw) * d.xz; return d; }

float ecBox(vec3 p, vec3 b) { vec3 d = abs(p) - b; return min(max(d.x, max(d.y, d.z)), 0.0) + length(max(d, 0.0)); }
/* rounded, slightly tapering tower of radius r and height h standing on y = 0 */
float ecTowerSd(vec3 p, float r, float h) {
  float rr = r * (1.0 - 0.12 * clamp(p.y / h, 0.0, 1.0)) - 0.6;
  vec2 d = vec2(length(p.xz) - rr, abs(p.y - h * 0.5) - h * 0.5 + 0.6);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - 0.6;
}
float ecBlade;  // rotor angle, set once per pixel
/* one tower in row z0 for cell c: x = distance, y = local height inside the tower, z = its height */
vec3 ecTower(vec3 p, float c, float z0, float off) {
  c = clamp(c, -3.0, 3.0);
  float k = hash(vec2(c, z0));
  float h = 6.0 + 12.0 * k * k + (z0 > 30.0 ? 6.0 : 0.0);
  float r = 1.6 + 0.8 * hash(vec2(z0, c));
  vec3 q = p - vec3(c * 8.0 + off, 0.5, z0 + (hash(vec2(c, 5.0)) - 0.5) * 3.0);
  float d = ecTowerSd(q, r, h);
  if (hash(vec2(c + 0.5, z0)) < 0.2) d = 6.0; // an empty plot: the next tower is at least this far along the row
  return vec3(d, q.y, h);
}
/* a lower bound of the distance to a turbine (q relative to its base): the pole, or the rotor disc and nacelle */
float ecTurbBound(vec3 q) {
  vec3 hq = q - vec3(0.0, 13.0, -0.95);
  return min(max(length(q.xz) - 0.32, q.y - 13.1), max(length(hq.xy) - 5.75, abs(hq.z) - 1.0));
}
float ecTurbine(vec3 q, float i) {
  float pole = max(length(q.xz) - 0.3 + 0.012 * q.y, abs(q.y - 6.5) - 6.5);
  vec3 hq = q - vec3(0.0, 13.0, -0.45);
  float nac = length(vec3(hq.xy, max(abs(hq.z + 0.5) - 0.6, 0.0))) - 0.38;
  vec2 bq = ecRot(ecBlade + i * 1.7) * hq.xy;
  float sector = 2.0944;
  float a = mod(atan(bq.y, bq.x) + sector * 0.5, sector) - sector * 0.5;
  vec2 b2 = length(bq) * vec2(cos(a), sin(a));
  float blade = ecBox(vec3(b2.x - 2.8, b2.y, hq.z), vec3(2.7, 0.26 - 0.045 * b2.x, 0.05)) - 0.03;
  return min(min(pole, nac), blade);
}
/* x: distance, y: material (1 glass, 2 garden, 3 white, 5 train), z: tower height (glass), w: local y.
   The shore is not in here: ecShore hits it analytically (sphere tracing crawls along a flat terrace). */
vec4 ecMap(vec3 p) {
  vec4 r = vec4(1e3, 3.0, 0.0, 0.0);
  // two rows of towers: the tower in p's cell; a neighbour's (radius < 2.4 in an 8 wide cell) is at least 1.6 past the cell edge
  for (int row = 0; row < 2; row++) {
    float z0 = row == 0 ? 27.0 : 37.0, off = row == 0 ? 0.0 : 4.0;
    if (abs(p.z - z0) > 6.0) { r.x = min(r.x, abs(p.z - z0) - 4.0); continue; } // far from this row: a safe step only
    float fx = (p.x - off) / 8.0;
    float c = floor(fx + 0.5);
    vec3 t = ecTower(p, c, z0, off);
    t.x = min(t.x, (0.5 - abs(fx - c)) * 8.0 + 1.6);
    if (t.x < r.x) {
      // roof garden on top, a planted terrace ring halfway up
      float green = step(t.z - 0.45, t.y) + step(abs(t.y - t.z * 0.55), 0.35);
      r = vec4(t.x + 0.06 * step(abs(t.y - t.z * 0.55), 0.35), green > 0.0 ? 2.0 : 1.0, t.z, t.y);
    }
  }
  // wind turbines along the shore: a cheap bound (pole, rotor disc) for each, the exact shape only for the nearest
  if (p.z < 32.0) { // every turbine lies at z < 31.5 and the march only moves toward +z
    vec3 q0 = p - vec3(-20.0, 0.5, 20.6), q1 = p - vec3(-30.0, 0.5, 25.0), q2 = p - vec3(21.0, 0.5, 20.6);
  float b0 = ecTurbBound(q0), b1 = ecTurbBound(q1), b2 = ecTurbBound(q2);
  vec3 q = q0; float bn = b0, bo = min(b1, b2), ti = 0.0;
  if (b1 < bn) { q = q1; bo = min(b0, b2); bn = b1; ti = 1.0; }
  if (b2 < bn) { q = q2; bo = min(b0, b1); bn = b2; ti = 2.0; }
  float dt = min(bn < 0.3 ? ecTurbine(q, ti) : bn, bo);
  if (dt < r.x) r = vec4(dt, 3.0, 0.0, 0.0);
  }
  // monorail: a white beam on pillars, and a train gliding along it
  vec3 m = p - vec3(0.0, 5.0, 22.0);
  if (abs(m.z) > 1.5 || m.y > 2.0) return vec4(min(r.x, max(abs(m.z) - 0.55, m.y - 1.3)), r.yzw); // far from the rail
  float beam = ecBox(m, vec3(40.0, 0.18, 0.3));
  float px = mod(m.x + 5.0, 10.0) - 5.0;
  float pil = ecBox(vec3(px, m.y + 2.5, m.z), vec3(0.22, 2.5, 0.22));
  float dm = min(beam, pil);
  if (dm < r.x) r = vec4(dm, 3.0, 0.0, 0.0);
  float tx = mod(uTime * 5.0, 90.0) - 45.0;
  vec3 tq = m - vec3(tx, 0.75, 0.0);
  float train = length(vec3(max(abs(tq.x) - 3.5, 0.0), tq.y, tq.z)) - 0.5;
  if (train < r.x) r = vec4(train, 5.0, 0.0, tq.y);
  return r;
}
vec3 ecNormal(vec3 p) {
  const vec2 e = vec2(0.003, -0.003);
  return normalize(e.xyy * ecMap(p + e.xyy).x + e.yyx * ecMap(p + e.yyx).x + e.yxy * ecMap(p + e.yxy).x + e.xxx * ecMap(p + e.xxx).x);
}
/* everything but the shore stands in the slab z 14-41.5: march only inside it */
vec4 ecMarch(vec3 ro, vec3 rd, float tmax, int steps, float relax) {
  if (rd.z <= 0.0) return vec4(-1.0);
  float t = max(0.05, (14.0 - ro.z) / rd.z);
  tmax = min(tmax, (41.5 - ro.z) / rd.z);
  if (rd.y > 0.0) tmax = min(tmax, (25.0 - ro.y) / rd.y); // nothing stands taller than 24.5
  for (int i = 0; i < 64; i++) {
    if (i >= steps || t > tmax) break;
    vec4 h = ecMap(ro + rd * t);
    if (h.x < 0.004 * t) return vec4(t, h.yzw);
    t += h.x * relax;
  }
  return vec4(-1.0);
}
/* the far shore: a flat grassy terrace (top y 0.5 from z 19.5) with a rounded front edge; t, or 1e9; n out */
float ecShore(vec3 ro, vec3 rd, out vec3 n) {
  n = vec3(0.0, 1.0, 0.0);
  if (rd.y >= 0.0) return 1e9;
  float t = (0.5 - ro.y) / rd.y;
  if (ro.z + rd.z * t >= 19.5) return t;
  vec2 o = vec2(ro.y, ro.z - 19.5), dv = rd.yz;
  float a = dot(dv, dv), b = dot(o, dv), h = b * b - a * (dot(o, o) - 0.25);
  if (h < 0.0) return 1e9;
  t = (-b - sqrt(h)) / a;
  vec2 pc = o + dv * t;
  if (pc.x < 0.0 || pc.y > 0.0) return 1e9;
  n = vec3(0.0, pc * 2.0);
  return t;
}
vec3 ecSkyL(vec3 ro, vec3 rdL) {
  vec3 w = ecToW(rdL);
  vec3 col = aeroSky(w);
  if (w.y <= 0.01) return col;
  // the same cumulus layer as clouds(), from 3 octaves: reflections and the sky do not need the fine ones
  vec2 p = ro.xz + w.xz * ((60.0 - ro.y) / w.y);
  float c = smoothstep(0.45, 0.85, fbm3(p * 0.012 + vec2(uTime * 0.01, 0.0)) + 0.047);
  col = mix(col, vec3(1.0), c * smoothstep(0.0, 0.25, w.y) * 0.85);
  return col + vec3(1.0, 0.92, 0.75) * 0.05 * pow(max(1.0 - w.y, 0.0), 6.0); // a soft glow low on the horizon
}
const vec3 ecHaze = vec3(0.78, 0.92, 1.0);
vec3 ecShade(vec3 p, vec3 rd, vec4 h, vec3 n, bool cheap) {
  vec3 sun = ecToL(sunDir());
  float dif = max(dot(n, sun), 0.0);
  vec3 r = reflect(rd, n);
  float s1 = max(dot(r, sun), 0.0), s4 = s1 * s1; s4 *= s4;
  float s16 = s4 * s4; s16 *= s16;
  float spec = s16 * s16 * s16 * s4 * s4 * s4; // ^60 by multiplying: pow() costs a log and an exp
  float amb = 0.35 + 0.25 * n.y;
  vec3 col;
  if (h.y < 1.5) {
    // glass: sky reflection over teal glass, floor lines, softly glowing windows
    float fr = 1.0 - max(dot(-rd, n), 0.0), fres = fr * fr * fr;
    vec3 env = cheap ? mix(ecHaze, vec3(0.2, 0.55, 0.9), max(r.y, 0.0)) : ecSkyL(p, r);
    vec3 glass = vec3(0.05, 0.42, 0.58) * (amb + 0.6 * dif);
    float fl = fract(h.w * 1.1);
    float slab = smoothstep(0.0, 0.06, fl) * smoothstep(0.22, 0.16, fl);
    float ang = atan(n.z, n.x) * 6.0;
    vec2 win = vec2(floor(ang), floor(h.w * 1.1));
    float lit = step(0.55, hash(win + h.z));
    col = mix(glass, env, 0.35 + 0.55 * fres);
    col = mix(col, vec3(0.92, 0.97, 1.0) * (0.5 + 0.6 * dif), slab * 0.8);
    col += vec3(1.0, 0.85, 0.5) * lit * (1.0 - slab) * 0.1; // steady: lamps do not pulse
    col += spec * 2.0;
  } else if (h.y < 2.5) {
    float tuft = fbm3(p.xz * 2.0 + p.y) + 0.047;
    col = mix(vec3(0.15, 0.5, 0.12), vec3(0.55, 0.88, 0.3), tuft) * (amb + 0.8 * dif);
  } else if (h.y < 3.5) {
    col = vec3(0.95, 0.97, 1.0) * (amb + 0.75 * dif) + spec * 0.8;
  } else if (h.y < 4.5) {
    float g = fbm3(p.xz * 0.4) + 0.047;
    col = mix(vec3(0.25, 0.62, 0.2), vec3(0.61, 0.88, 0.36), g) * (amb + 0.7 * dif);
    col = mix(col, vec3(0.9, 0.88, 0.75), smoothstep(-0.4, -0.9, n.z) * 0.6); // sandy bank
  } else {
    float stripe = smoothstep(0.08, 0.0, abs(h.w - 0.1));
    col = mix(vec3(0.95, 0.97, 1.0) * (amb + 0.75 * dif), vec3(0.0, 0.62, 0.78), stripe) + spec;
  }
  return col;
}
vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  ecBlade = uTime * 1.1; // constant rate
  vec2 q = uv();
  vec3 ro = vec3(sin(uTime * 0.04) * 6.0, 3.2 + 0.5 * sin(uTime * 0.09), -24.0 + sin(uTime * 0.06) * 3.0);
  vec3 ta = vec3(sin(uTime * 0.03) * 4.0, 9.0, 30.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.5));
  vec3 roW = ecToW(ro);
  vec3 col;
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec3 sn;
  float tS = ecShore(ro, rd, sn);
  vec4 h = ecMarch(ro, rd, min(min(tW, tS), 160.0), 64, 1.0);
  if (h.x > 0.0 || tS < tW) {
    if (h.x < 0.0) h = vec4(tS, 4.0, 0.0, 0.0);
    vec3 p = ro + rd * h.x;
    col = ecShade(p, rd, h, h.y > 3.5 && h.y < 4.5 ? sn : ecNormal(p), false);
    col = mix(col, ecHaze, 1.0 - exp(-h.x * 0.006));
  } else if (tW < 1e8) {
    // calm lake: gentle ripples, mirror of the city and the sky
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * vec2(0.8, 1.6) + vec2(0.0, uTime * 0.4);
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.02 * (1.0 + uHigh), 1.0, (noise(w + 5.1) - 0.5) * 0.03 * (1.0 + uHigh)));
    vec3 r = reflect(rd, n);
    float f1 = 1.0 - max(-rd.y, 0.0), f2 = f1 * f1, fres = 0.15 + 0.85 * f2 * f2 * f1;
    vec3 refl;
    vec4 hr = ecMarch(p, r, 100.0, 22, 1.2);
    if (hr.x > 0.0) {
      vec3 pr = p + r * hr.x;
      refl = mix(ecShade(pr, r, hr, ecNormal(pr), true), ecHaze, 1.0 - exp(-(tW + hr.x) * 0.006));
    } else refl = ecSkyL(roW, r);
    col = mix(mix(vec3(0.02, 0.4, 0.46), vec3(0.0, 0.26, 0.4), smoothstep(8.0, 60.0, tW)), refl, fres);
    vec3 sunL = ecToL(sunDir());
    float g = max(dot(r, sunL), 0.0), g4 = g * g; g4 *= g4; // ^300 = ^256 ^32 ^8 ^4
    float g8 = g4 * g4, g32 = g8 * g8; g32 *= g32;
    float g256 = g32 * g32; g256 *= g256; g256 *= g256;
    col += vec3(1.0, 0.95, 0.85) * g256 * g32 * g8 * g4 * 2.0;
    col += vec3(0.9, 1.0, 1.0) * smoothstep(0.82, 0.96, noise(w * 3.0 + 9.0)) * fres * 0.35 * exp(-tW * 0.012); // glints on the ripples
    col = mix(col, ecHaze, 1.0 - exp(-tW * 0.005));
  } else {
    col = ecSkyL(roW, rd);
  }
  col *= 1.0 + 0.025 * (0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0))); // a slow swell, half a beat wide
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(vec3(l), col, 1.12);
  gl_FragColor = vec4(cfRoll(col), 1.0);
}
` };
