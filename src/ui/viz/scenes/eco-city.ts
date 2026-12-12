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
/* x: distance, y: material (1 glass, 2 garden, 3 white, 4 grass shore, 5 train), z: tower height (glass), w: local y */
vec4 ecMap(vec3 p) {
  // far shore: a flat grassy terrace with a rounded edge
  vec2 sd = vec2(19.0 - p.z, p.y - 0.5) + 0.5;
  vec4 r = vec4(min(max(sd.x, sd.y), 0.0) + length(max(sd, 0.0)) - 0.5, 4.0, 0.0, 0.0);
  // two rows of towers, each cell checks its nearest neighbour too
  for (int row = 0; row < 2; row++) {
    float z0 = row == 0 ? 27.0 : 37.0, off = row == 0 ? 0.0 : 4.0;
    float fx = (p.x - off) / 8.0;
    float c = floor(fx + 0.5);
    float c2 = c + (fx - c > 0.0 ? 1.0 : -1.0);
    vec3 t = ecTower(p, c, z0, off);
    vec3 t2 = ecTower(p, c2, z0, off);
    if (t2.x < t.x) t = t2;
    if (t.x < r.x) {
      // roof garden on top, a planted terrace ring halfway up
      float green = step(t.z - 0.45, t.y) + step(abs(t.y - t.z * 0.55), 0.35);
      r = vec4(t.x + 0.06 * step(abs(t.y - t.z * 0.55), 0.35), green > 0.0 ? 2.0 : 1.0, t.z, t.y);
    }
  }
  // wind turbines along the shore
  for (int i = 0; i < 3; i++) {
    vec3 tb = i == 0 ? vec3(-20.0, 0.5, 20.6) : (i == 1 ? vec3(-30.0, 0.5, 25.0) : vec3(21.0, 0.5, 20.6));
    vec3 q = p - tb;
    if (length(q.xz) > 6.0 || q.y > 19.0) { r.x = min(r.x, max(length(q.xz) - 5.6, q.y - 18.6)); continue; } // far: a safe step only
    float pole = max(length(q.xz) - 0.3 + 0.012 * q.y, abs(q.y - 6.5) - 6.5);
    vec3 hq = q - vec3(0.0, 13.0, -0.45);
    float nac = length(vec3(hq.xy, max(abs(hq.z + 0.5) - 0.6, 0.0))) - 0.38;
    vec2 bq = ecRot(ecBlade + float(i) * 1.7) * hq.xy;
    float sector = 2.0944;
    float a = mod(atan(bq.y, bq.x) + sector * 0.5, sector) - sector * 0.5;
    vec2 b2 = length(bq) * vec2(cos(a), sin(a));
    float blade = ecBox(vec3(b2.x - 2.8, b2.y, hq.z), vec3(2.7, 0.26 - 0.045 * b2.x, 0.05)) - 0.03;
    float d = min(min(pole, nac), blade);
    if (d < r.x) r = vec4(d, 3.0, 0.0, 0.0);
  }
  // monorail: a white beam on pillars, and a train gliding along it
  vec3 m = p - vec3(0.0, 5.0, 22.0);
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
vec4 ecMarch(vec3 ro, vec3 rd, float tmax, int steps) {
  float t = 0.05;
  for (int i = 0; i < 100; i++) {
    if (i >= steps) break;
    vec4 h = ecMap(ro + rd * t);
    if (h.x < 0.002 * t) return vec4(t, h.yzw);
    t += h.x * 0.9;
    if (t > tmax) break;
  }
  return vec4(-1.0);
}
vec3 ecSkyL(vec3 ro, vec3 rdL) {
  vec3 w = ecToW(rdL);
  return clouds(ro, w, aeroSky(w));
}
const vec3 ecHaze = vec3(0.78, 0.92, 1.0);
vec3 ecShade(vec3 p, vec3 rd, vec4 h, bool cheap) {
  vec3 n = ecNormal(p);
  vec3 sun = ecToL(sunDir());
  float dif = max(dot(n, sun), 0.0);
  vec3 r = reflect(rd, n);
  float spec = pow(max(dot(r, sun), 0.0), 60.0);
  float amb = 0.35 + 0.25 * n.y;
  vec3 col;
  if (h.y < 1.5) {
    // glass: sky reflection over teal glass, floor lines, softly glowing windows
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
    vec3 env = cheap ? mix(ecHaze, vec3(0.2, 0.55, 0.9), max(r.y, 0.0)) : ecSkyL(p, r);
    vec3 glass = vec3(0.05, 0.42, 0.58) * (amb + 0.6 * dif);
    float fl = fract(h.w * 1.1);
    float slab = smoothstep(0.0, 0.06, fl) * smoothstep(0.22, 0.16, fl);
    float ang = atan(n.z, n.x) * 6.0;
    vec2 win = vec2(floor(ang), floor(h.w * 1.1));
    float lit = step(0.55, hash(win + h.z));
    col = mix(glass, env, 0.35 + 0.55 * fres);
    col = mix(col, vec3(0.92, 0.97, 1.0) * (0.5 + 0.6 * dif), slab * 0.8);
    col += vec3(1.0, 0.85, 0.5) * lit * (1.0 - slab) * (0.06 + 0.22 * uPulse);
    col += spec * 2.0;
  } else if (h.y < 2.5) {
    float tuft = fbm(p.xz * 2.0 + p.y);
    col = mix(vec3(0.15, 0.5, 0.12), vec3(0.55, 0.88, 0.3), tuft) * (amb + 0.8 * dif);
  } else if (h.y < 3.5) {
    col = vec3(0.95, 0.97, 1.0) * (amb + 0.75 * dif) + spec * 0.8;
  } else if (h.y < 4.5) {
    float g = fbm(p.xz * 0.4);
    col = mix(vec3(0.25, 0.62, 0.2), vec3(0.61, 0.88, 0.36), g) * (amb + 0.7 * dif);
    col = mix(col, vec3(0.9, 0.88, 0.75), smoothstep(-0.4, -0.9, n.z) * 0.6); // sandy bank
  } else {
    float stripe = smoothstep(0.08, 0.0, abs(h.w - 0.1));
    col = mix(vec3(0.95, 0.97, 1.0) * (amb + 0.75 * dif), vec3(0.0, 0.7, 0.85) * (0.5 + 0.5 * uPulse), stripe) + spec;
  }
  return col;
}
void main() {
  ecBlade = uTime * 1.1 + uBass * 0.12; // the scene clock already speeds up with energetic music
  vec2 q = uv();
  vec3 ro = vec3(sin(uTime * 0.04) * 6.0, 3.2 + 0.5 * sin(uTime * 0.09) + uPulse * 0.05, -24.0 + sin(uTime * 0.06) * 3.0);
  vec3 ta = vec3(sin(uTime * 0.03) * 4.0, 9.0, 30.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.5));
  vec3 roW = ecToW(ro);
  vec3 col;
  float tW = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec4 h = ecMarch(ro, rd, min(tW, 160.0), 100);
  if (h.x > 0.0) {
    vec3 p = ro + rd * h.x;
    col = ecShade(p, rd, h, false);
    col = mix(col, ecHaze, 1.0 - exp(-h.x * 0.006));
  } else if (tW < 1e8) {
    // calm lake: gentle ripples, mirror of the city and the sky
    vec3 p = ro + rd * tW;
    vec2 w = p.xz * vec2(0.8, 1.6) + vec2(0.0, uTime * 0.4);
    vec3 n = normalize(vec3((noise(w) - 0.5) * 0.02 * (1.0 + uHigh), 1.0, (noise(w + 5.1) - 0.5) * 0.03 * (1.0 + uHigh)));
    vec3 r = reflect(rd, n);
    float fres = 0.15 + 0.85 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    vec3 refl;
    vec4 hr = ecMarch(p, r, 120.0, 44);
    if (hr.x > 0.0) {
      vec3 pr = p + r * hr.x;
      refl = mix(ecShade(pr, r, hr, true), ecHaze, 1.0 - exp(-(tW + hr.x) * 0.006));
    } else refl = ecSkyL(roW, r);
    col = mix(vec3(0.0, 0.33, 0.42), refl, fres);
    vec3 sunL = ecToL(sunDir());
    col += vec3(1.0, 0.95, 0.85) * pow(max(dot(r, sunL), 0.0), 300.0) * 2.0;
    col = mix(col, ecHaze, 1.0 - exp(-tW * 0.005));
  } else {
    col = ecSkyL(roW, rd);
  }
  col *= 1.0 + uPulse * 0.04;
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(vec3(l), col, 1.12);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
` };
