import type { Scene } from '../scene';

/** Oceanscraper: underwater, looking up at the bright Snell's-window disc of sky, with the white glass pods
 *  and perforated hub of a floating city hanging from the surface like keels. */
export const OCEANSCRAPER: Scene = { id: 'oceanscraper', name: 'Oceanscraper', glsl: `
const float OS_RING = 10.0;                  // pod ring radius
const vec3 OS_POD = vec3(3.8, 3.4, 1.8);     // pod radii: radial, vertical, tangential
const float OS_PODY = -1.6;                  // pod centre depth (lowest tip at -5.0)
const vec3 OS_HUB = vec3(0.0, -0.4, 0.0);
const float OS_HUBR = 3.3;

/* ray vs ellipsoid in the frame (u radial, up, v tangential); returns t and the world normal */
float osPod(vec3 ro, vec3 rd, vec3 c, vec2 u, out vec3 n) {
  vec3 o = ro - c;
  vec3 lo = vec3(dot(o.xz, u), o.y, dot(o.xz, vec2(-u.y, u.x))) / OS_POD;
  vec3 ld = vec3(dot(rd.xz, u), rd.y, dot(rd.xz, vec2(-u.y, u.x))) / OS_POD;
  float a = dot(ld, ld), b = dot(lo, ld), h = b * b - a * (dot(lo, lo) - 1.0);
  if (h < 0.0) return 1e9;
  float t = (-b - sqrt(h)) / a;
  vec3 ln = (lo + ld * t) / OS_POD;
  n = normalize(vec3(u.x * ln.x - u.y * ln.z, ln.y, u.y * ln.x + u.x * ln.z));
  return t > 0.0 ? t : 1e9;
}
float osSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : 1e9;
}
/* nearest piece of the city along a ray: 0 none, 1 hub, 2 pod (id in podId, local point in lp) */
float osCity(vec3 ro, vec3 rd, out vec3 n, out float what, out float podId) {
  float tb = 1e9; what = 0.0; podId = 0.0; n = vec3(0.0, 1.0, 0.0);
  vec3 oc = ro - vec3(0.0, -1.6, 0.0);                       // bounding sphere (r 14) round hub and pods
  float bb = dot(oc, rd), bc = dot(oc, oc) - 196.0;
  if (bc > 0.0 && (bb > 0.0 || bb * bb < bc)) return tb;
  float th = osSphere(ro, rd, OS_HUB, OS_HUBR);
  if (th < tb) { tb = th; what = 1.0; n = normalize(ro + rd * th - OS_HUB); }
  for (int i = 0; i < 7; i++) {
    float a = float(i) * 0.8976 + 0.3;           // 2 pi / 7
    vec2 u = vec2(cos(a), sin(a));
    vec3 pn;
    float tp = osPod(ro, rd, vec3(u.x * OS_RING, OS_PODY, u.y * OS_RING), u, pn);
    if (tp < tb) { tb = tp; what = 2.0; n = pn; podId = float(i); }
  }
  return tb;
}
float osCaustic(vec2 p) {
  float t = uTime * 0.7;
  float a = noise(p * 0.9 + vec2(t, t * 0.6));
  float b = noise(p * 1.1 + vec2(-t * 0.7, t * 0.4) + 5.0);
  return pow(1.0 - abs(a - b), 9.0);
}
/* the shared cloud layer with 3 octaves: blurred through the window anyway */
vec3 osClouds(vec3 ro, vec3 rd, vec3 col) {
  if (rd.y <= 0.01) return col;
  vec2 p = (ro.xz + rd.xz * ((60.0 - ro.y) / rd.y)) * 0.012 + vec2(uTime * 0.01, 0.0);
  float v = 0.5 * noise(p) + 0.25 * noise(p * 2.03 + vec2(1.7, 9.2)) + 0.125 * noise(p * 4.12 + vec2(5.2, 27.9));
  return mix(col, vec3(1.0), smoothstep(0.4, 0.75, v) * smoothstep(0.0, 0.25, rd.y) * 0.85);
}
vec3 osDeep(vec3 rd) {
  return mix(vec3(0.03, 0.13, 0.25), vec3(0.17, 0.43, 0.56), smoothstep(-0.4, 0.9, rd.y));
}
/* the city's shell: white, with a lattice of green-tinted glass on the pods and round holes on the hub */
vec3 osShell(vec3 p, vec3 rd, vec3 n, float what, float podId, bool above) {
  vec3 L = normalize(vec3(0.3, 1.0, 0.2));
  vec3 col;
  float glow = 0.0;
  if (what < 1.5) {
    vec3 s = normalize(p - OS_HUB);
    float lat = asin(clamp(s.y, -1.0, 1.0)), lon = atan(s.z, s.x);
    vec2 g = vec2(lon * 3.8, lat * 7.6);
    g.x += 0.5 * mod(floor(g.y), 2.0);                     // offset rows: a honeycomb of round holes
    float hole = smoothstep(0.34, 0.28, length(fract(g) - 0.5));
    col = mix(vec3(0.92, 0.95, 0.96), vec3(0.25, 0.55, 0.55), hole);
    glow = hole * 0.45;                                     // steady: a light that pulses with the beat looks wrong
    col += vec3(0.45, 1.0, 0.95) * glow;
  } else {
    float a = podId * 0.8976 + 0.3;
    vec2 u = vec2(cos(a), sin(a));
    vec3 o = p - vec3(u.x * OS_RING, OS_PODY, u.y * OS_RING);
    vec3 lp = vec3(dot(o.xz, u), o.y, dot(o.xz, vec2(-u.y, u.x))) / OS_POD;
    // glass panels on the flanks, ribbed by a diamond lattice
    float panel = smoothstep(0.5, 0.62, abs(lp.z)) * smoothstep(0.7, 0.5, abs(lp.x)) * smoothstep(-0.75, -0.55, lp.y);
    vec2 dg = vec2(lp.x * 7.0 + lp.y * 5.0, lp.x * 7.0 - lp.y * 5.0);
    vec2 fd = abs(fract(dg) - 0.5);
    float rib = smoothstep(0.38, 0.46, max(fd.x, fd.y));
    vec3 green = mix(vec3(0.47, 0.57, 0.33), vec3(0.75, 0.91, 0.75), noise(lp.xy * 9.0 + podId));
    vec3 glass = mix(green, vec3(0.75, 0.91, 0.75), 0.3) * (0.55 + 0.6 * uMid);
    col = mix(vec3(0.91, 0.93, 0.94), glass, panel * (1.0 - rib * 0.85));
    // a glowing window band round the keel
    float band = smoothstep(0.06, 0.0, abs(lp.y + 0.45)) * (1.0 - panel);
    col += vec3(0.75, 0.95, 0.78) * band * (0.4 + 0.9 * uMid);
    if (above) col = mix(col, green * 0.9, smoothstep(0.55, 0.8, lp.y + noise(lp.xz * 6.0) * 0.25)); // gardens on top
  }
  float dif = 0.45 + 0.55 * max(dot(n, L), 0.0);
  if (!above) dif = 0.55 + 0.35 * max(-n.y, 0.0) + 0.25 * max(n.y, 0.0); // under water: soft light from every side
  col *= dif;
  col += pow(max(dot(reflect(rd, n), L), 0.0), 40.0) * (above ? 0.8 : 0.3);
  if (!above) {
    col += vec3(0.6, 1.0, 1.0) * osCaustic(p.xz * 0.7 + p.y * 0.4) * (0.2 + 0.6 * uHigh); // caustic shimmer
    col += vec3(0.4, 0.8, 0.95) * pow(1.0 - max(dot(-rd, n), 0.0), 3.0) * 0.45;           // aqua rim
  }
  return col;
}

vec3 cfRoll(vec3 c) { // roll off highlights, keep the hue: no flat white or single-channel clipping
  c = max(c, vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  return m > 0.85 ? c * (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m : c;
}
void main() {
  vec2 q = uv();
  float t = uTime;
  // orbit outside and far below the city: radius 13, depth 16 to 18 (the pods reach down to 5.0)
  float ang = t * 0.045 + 1.0;
  vec3 ro = vec3(cos(ang) * 13.0, -17.0 + sin(t * 0.17) * 0.8, sin(ang) * 13.0);
  float lift = 0.5 + 0.5 * sin(t * 0.07);                 // every so often the view tips up under the window
  float pitch = 0.98 + 0.26 * lift;                       // 56..71 degrees up, leaning toward the hub
  vec2 toHub = -normalize(ro.xz);
  vec3 fwd = vec3(toHub.x * cos(pitch), sin(pitch), toHub.y * cos(pitch));
  mat3 cam = lookAt(ro, ro + fwd);
  vec3 rd = cam * normalize(vec3(q, 0.8));
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous

  vec3 n; float what, podId;
  float tC = osCity(ro, rd, n, what, podId);
  float tS = rd.y > 0.0 ? -ro.y / rd.y : 1e9;
  vec3 col;
  float tO;
  if (tC < tS) {
    vec3 p = ro + rd * tC;
    col = osShell(p, rd, n, what, podId, false);
    tO = tC;
  } else if (tS < 1e8) {
    // the surface from below: Snell's window to the sky, total reflection outside it
    vec3 p = ro + rd * tS;
    vec2 w = p.xz;
    float amp = 0.02 + 0.04 * uBass;
    vec2 g = vec2(cos(w.x * 1.3 + t * 1.6) + 0.6 * cos(w.x * 0.9 + w.y * 1.4 - t * 1.3),
                  cos(w.y * 1.1 - t * 1.4) + 0.6 * cos(w.y * 1.7 - w.x * 0.8 + t * 1.1)) * amp;
    vec3 sn = normalize(vec3(g.x, -1.0, g.y));
    vec3 rf = refract(rd, sn, 1.33);
    vec3 rr = reflect(rd, sn);
    vec3 refl = osDeep(rr) * 0.7;
    vec3 mn; float mw, mi;
    float tm = osCity(p, rr, mn, mw, mi);      // outside the window the surface mirrors the keels
    if (tm < 1e8) refl = mix(osShell(p + rr * tm, rr, mn, mw, mi, false) * 0.75, refl, 1.0 - exp(-tm * 0.05));
    if (dot(rf, rf) > 0.0) {
      // own sky gradient: the shared one has a low sun that would flare at the window rim
      vec3 sky = osClouds(p, rf, mix(vec3(0.78, 0.93, 1.0), vec3(0.10, 0.45, 0.88), pow(max(rf.y, 0.0), 0.55)));
      vec3 an; float aw, ai;
      float ta2 = osCity(p, rf, an, aw, ai);
      if (ta2 < 1e8) sky = osShell(p + rf * ta2, rf, an, aw, ai, true);
      float tr = smoothstep(0.0, 0.35, rf.y);          // dims toward the rim
      col = mix(refl, sky * 1.05, 0.35 + 0.65 * tr);
      col = mix(col, vec3(0.86, 0.95, 1.0), (1.0 - tr) * 0.35);              // bright rim of the window
    } else {
      col = refl;
    }
    tO = tS;
  } else {
    col = osDeep(rd);
    tO = 60.0;
  }
  // underwater haze
  col = mix(col, osDeep(rd), 1.0 - exp(-tO * (tC < tS ? 0.022 : 0.035)));

  // god rays fanning down from the zenith (2D, round its projection on screen)
  vec3 zc = vec3(0.0, 1.0, 0.0) * cam;
  vec2 zp = zc.xy / max(zc.z, 0.05) * 0.8;
  vec2 dv = q - zp;
  float ra = atan(dv.y, dv.x), rl = length(dv);
  float shaft = noise(vec2(ra * 7.0, t * 0.25)) * noise(vec2(ra * 13.0 + 3.0, -t * 0.2));
  col += vec3(0.62, 0.86, 0.95) * smoothstep(0.15, 0.6, shaft) * exp(-rl * 1.1) * smoothstep(0.02, 0.25, rl) * (0.25 + 0.45 * uBass) * smoothstep(0.0, 12.0, tO);
  col += vec3(0.75, 0.92, 1.0) * exp(-rl * rl * 30.0) * (0.25 + 0.2 * uBass);   // the sun glare through the window

  // bubbles: a steady column beside each pod's outer end, and a burst on every beat
  float tB = tO; vec3 cB = vec3(0.0); float rB = 1.0;
  float burst = step(0.001, uPulse) * max(1.0 - ph, 0.0);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float a = fi * 0.8976 + 0.3;
    vec2 u = vec2(cos(a), sin(a));
    vec3 base = vec3(u.x * (OS_RING + 4.6), -6.5, u.y * (OS_RING + 4.4));
    vec2 oc = ro.xz - base.xz;
    // bound the whole column first: the ray must pass within 0.7 of its axis (seen from above) and through its sphere
    if (abs(oc.x * rd.z - oc.y * rd.x) < 0.7 * length(rd.xz) && osSphere(ro, rd, base + vec3(0.0, 3.4, 0.0), 4.0) < tB) {
      for (int j = 0; j < 4; j++) {
        float fj = float(j);
        float y = fract(t * 0.07 + fj * 0.25 + hash(vec2(fi, fj)) * 0.1) * 6.4;
        float r = (0.10 + 0.08 * hash(vec2(fi, fj + 3.0))) * (0.8 + y * 0.06) * (1.0 + 0.25 * uBass);
        vec3 bc = base + vec3(sin(y * 1.9 + fi) * 0.25, y, cos(y * 1.4 + fj) * 0.25);
        float tb = osSphere(ro, rd, bc, r);
        if (tb < tB) { tB = tb; cB = bc; rB = r; }
      }
    }
    // beat burst: rising from just under the pod keel, gone before the next beat
    if (burst > 0.0 && osSphere(ro, rd, vec3(u.x * (OS_RING + 0.6), -5.7 + ph * 3.5, u.y * (OS_RING + 0.6)), 2.2) < tB) {
      for (int j = 0; j < 4; j++) {
        vec2 hj = vec2(fi * 4.0 + float(j), floor(uBeat));
        vec3 kb = vec3(u.x * (OS_RING + (hash(hj) - 0.3) * 3.0), -5.7 + ph * 3.5, u.y * (OS_RING + (hash(hj) - 0.3) * 3.0));
        kb += vec3(-u.y, 0.0, u.x) * (hash(hj + 2.0) - 0.5) * 2.0;
        float rk = (0.06 + 0.08 * hash(hj + 5.0)) * burst;
        float tk = osSphere(ro, rd, kb, rk);
        if (tk < tB) { tB = tk; cB = kb; rB = rk; }
      }
    }
  }
  if (tB < tO) {
    vec3 p = ro + rd * tB;
    vec3 bn = (p - cB) / rB;
    float fres = pow(1.0 - max(dot(-rd, bn), 0.0), 2.5);
    vec3 r = reflect(rd, bn);
    vec3 bub = col * 0.75 + osDeep(r) * fres * 1.3 + pow(max(r.y, 0.0), 30.0) * 1.4 + vec3(0.8, 1.0, 1.0) * smoothstep(0.7, 1.0, -bn.y) * 0.3;
    col = mix(col, bub, exp(-tB * 0.04));
  }

  col *= 1.0 - 0.2 * dot(q, q);
  gl_FragColor = vec4(pow(cfRoll(col), vec3(0.95)), 1.0);
}
` };
