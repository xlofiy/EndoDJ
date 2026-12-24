import type { Scene } from '../scene';

/**
 * Glass Canyon: flying down a green terraced canyon above a clear aqua river, cascades spilling down the
 * terraces, light shafts in the haze. The lens cycles: skimming the water with a wide lens (walls rush past),
 * a long telephoto up the canyon from mid height, and a high god's-eye view that tilts up to the horizon.
 * The camera always flies over the river centreline, where the walls cannot reach.
 */
export const GLASS_CANYON: Scene = { id: 'canyon', name: 'Glass Canyon', glsl: `
const float GC_W = 3.6;    // river half width
const float GC_RIM = 30.0; // the terraces end in a plateau at this height
const float GC_FALL = 46.0; // one cascade per this many units of river
float gcClock() {
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0);
  return (uBeat == 0.0 && uPulse < 0.001) ? uTime * 2.0 : uBeat + ph;
}
float gcRiver(float z) { return 9.0 * sin(z * 0.035) + 4.0 * sin(z * 0.013 + 1.0); }
/* terrain height: river bed in the middle, terraced walls rising with the distance from the centreline */
float gcH(vec2 p, out float d) {
  d = abs(p.x - gcRiver(p.y));
  float u = max(d - GC_W, 0.0);
  float nz = noise(p * 0.11);
  float s = u * 0.22 + nz * 0.9 * smoothstep(0.0, 4.0, u);
  float k = floor(s), f = fract(s);
  float h = 2.7 * (k + smoothstep(0.58, 0.95, f)) + nz * 0.7;
  h = min(h, GC_RIM + nz * 3.0);
  return mix(-1.4 + 0.6 * smoothstep(0.0, GC_W, d), h, smoothstep(GC_W - 0.4, GC_W + 0.6, d));
}
float gcH(vec2 p) { float d; return gcH(p, d); }
vec3 gcSky(vec3 rd) {
  vec3 col = aeroSky(rd);
  if (rd.y > 0.02) {
    vec2 p = rd.xz / rd.y * 0.8 + vec2(0.0, uTime * 0.01);
    float c = 0.5 * noise(p) + 0.25 * noise(p * 2.03 + 1.7);
    col = mix(col, vec3(1.0), smoothstep(0.38, 0.62, c) * smoothstep(0.02, 0.2, rd.y) * 0.85);
  }
  return col;
}
vec3 gcHaze(vec3 rd) { return mix(vec3(0.72, 0.87, 0.9), vec3(0.85, 0.93, 1.0), smoothstep(-0.1, 0.3, rd.y)); }
/* terrain colour: grass ledges, warm banded rock risers, white cascades in their cells */
float gcT; // distance of the shaded point: moss and cascades are lost in the haze far away
vec3 gcGround(vec3 p, vec3 n) {
  vec3 L = sunDir();
  float flat_ = smoothstep(0.45, 0.8, n.y);
  vec3 rock = mix(vec3(0.72, 0.6, 0.48), vec3(0.85, 0.75, 0.6), 0.5 + 0.5 * sin(p.y * 3.0 + noise(p.xz * 0.3) * 2.0));
  vec3 grass = mix(vec3(0.28, 0.6, 0.22), vec3(0.5, 0.75, 0.28), noise(p.xz * 0.4));
  if (gcT < 110.0) rock = mix(rock, vec3(0.42, 0.6, 0.32), smoothstep(0.35, 0.75, noise(p.xz * 0.5 + p.y * 0.7)) * 0.6); // moss on the risers
  vec3 col = mix(rock, grass, flat_);
  float dif = max(dot(n, L), 0.0);
  col *= 0.45 + 0.75 * dif;
  // cascade: falls down the risers, pools on the ledges, in one cell per GC_FALL on one side
  float zc = (floor(p.z / GC_FALL) + 0.5) * GC_FALL;
  float side = hash(vec2(floor(p.z / GC_FALL), 4.2)) < 0.5 ? -1.0 : 1.0;
  float off = (p.x - gcRiver(p.z)) * side;
  float across = abs(p.z - zc - 2.5 * sin(off * 0.15)) - 1.1 - 0.3 * sin(p.y * 0.8);
  if (gcT < 220.0 && across < 0.4 && off > GC_W - 0.5 && p.y < 17.0 + 6.0 * hash(vec2(zc, 1.0))) {
    float m = smoothstep(0.4, -0.3, across);
    float streak = noise(vec2(p.z * 3.0, p.y * 0.6 + mod(uTime, 2000.0) * 2.4));
    vec3 fall = mix(vec3(0.75, 0.93, 0.95), vec3(1.0), smoothstep(0.35, 0.75, streak));
    vec3 pool = mix(vec3(0.2, 0.7, 0.75), vec3(0.85, 0.97, 1.0), 0.3 * dif);
    col = mix(col, mix(fall, pool, flat_), m);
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
  float bt = gcClock();
  float x = fract(bt);
  float swell = sin(x * 3.14159); swell *= swell; // 0 at both ends of the beat

  // framings: 0 skim the water (wide), 1 telephoto up the canyon, 2 god's-eye tilting up
  float cyc = uTime / 40.0;
  float k = floor(cyc), f = fract(cyc);
  float w = smoothstep(0.7, 1.0, f);
  float ia = mod(k, 3.0), ib = mod(k + 1.0, 3.0);
  // height, look-ahead distance, target height, focal length
  vec4 A = ia < 0.5 ? vec4(1.4, 14.0, 1.9, 0.62) : ia < 1.5 ? vec4(15.0, 85.0, 2.0, 3.0) : vec4(62.0, 22.0 + 50.0 * f, 0.0, 0.9);
  vec4 B = ib < 0.5 ? vec4(1.4, 14.0, 1.9, 0.62) : ib < 1.5 ? vec4(15.0, 85.0, 2.0, 3.0) : vec4(62.0, 22.0, 0.0, 0.9);
  vec4 fr = mix(A, B, w);
  float cz = mod(uTime, 2000.0) * 4.0; // shortcut: jumps once per 2000 s so noise keeps its float precision; fine while scenes rotate
  vec3 ro = vec3(gcRiver(cz), fr.x, cz);
  vec3 ta = vec3(gcRiver(cz + fr.y), fr.z, cz + fr.y);
  float roll = 0.05 * sin(uTime * 0.06) * (1.0 - smoothstep(0.62, 1.4, fr.w)) - 0.25 * (gcRiver(cz + 6.0) - gcRiver(cz)) / 6.0 * step(fr.w, 1.4); // bank into the bends
  q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q;
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, fr.w));

  float tw = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float tmax = min(tw, 170.0);
  float t = ro.y > GC_RIM + 3.0 && rd.y < 0.0 ? (ro.y - GC_RIM - 3.0) / -rd.y : 0.05;
  float hit = 0.0;
  if (ro.y > GC_RIM + 3.0 && rd.y >= 0.0) t = tmax;
  float tp = t, dp = 1e9;
  for (int i = 0; i < 22; i++) {
    if (t >= tmax) break;
    vec3 p = ro + rd * t;
    float lat;
    float d = p.y - gcH(p.xz, lat);
    if (d < 0.01 + t * 0.002) {
      if (d < 0.0 && dp < 1e8) t = tp + (t - tp) * dp / (dp - d); // stepped under: land on the crossing
      hit = 1.0; break;
    }
    if (p.y > GC_RIM + 3.0 && rd.y > 0.0) { t = 1e9; break; }
    tp = t; dp = d;
    // above the envelope of all terraces (height < 0.73 per unit from the river + 6) the air is empty: skip it
    float env = p.y - 6.0 - 0.73 * max(lat - GC_W, 0.0);
    t += max(max(d * 1.0, env / (0.73 + abs(rd.y))), 0.05 + t * 0.015);
  }
  if (hit < 0.5 && t < tmax) hit = 1.0; // out of steps on a grazing ray: shade where it stopped (the haze covers it)
  vec3 col;
  float tt;
  if (hit > 0.5) {
    tt = t;
    vec3 p = ro + rd * t;
    float e = 0.08 + t * 0.003;
    float h0 = gcH(p.xz);
    vec3 n = normalize(vec3(h0 - gcH(p.xz + vec2(e, 0.0)), e, h0 - gcH(p.xz + vec2(0.0, e))));
    gcT = t;
    col = gcGround(p, n);
  } else if (tw < 170.0 && t >= tw - 0.01) {
    tt = tw;
    vec3 p = ro + rd * tw;
    float bed = gcH(p.xz);
    float depth = clamp(-bed, 0.0, 1.5);
    // ripples drifting downstream (towards -z: the camera flies upstream)
    vec2 fp = p.xz * vec2(1.3, 0.7) + vec2(0.0, mod(uTime, 2000.0) * 1.5);
    float a = 0.025;
    vec3 wn = normalize(vec3((noise(fp) - noise(fp + vec2(0.4, 0.0))) * a * 10.0, 1.0, (noise(fp) - noise(fp + vec2(0.0, 0.4))) * a * 10.0));
    vec3 r = reflect(rd, wn);
    float fres = 0.08 + 0.92 * pow(1.0 - max(dot(-rd, wn), 0.0), 5.0);
    // fake reflection: low reflected rays see the green walls, higher ones the sky
    vec3 refl = mix(vec3(0.32, 0.55, 0.3), gcSky(r), smoothstep(0.08, 0.45, r.y));
    vec3 clear = mix(vec3(0.45, 0.85, 0.75), vec3(0.05, 0.42, 0.5), depth / 1.5);
    float foam = tw > 120.0 ? 0.0 : smoothstep(0.62, 0.8, noise(fp * 1.7)) * smoothstep(GC_W - 1.6, GC_W, abs(p.x - gcRiver(p.z))) * 0.5;
    col = mix(clear, refl, fres) + vec3(1.0, 0.96, 0.85) * pow(max(dot(r, sunDir()), 0.0), 200.0) * 1.5;
    col = mix(col, vec3(0.95, 1.0, 1.0), foam);
    col += vec3(0.6, 0.9, 1.0) * pow(1.0 - max(dot(-rd, wn), 0.0), 3.0) * 0.06; // aqua glass sheen
  } else {
    tt = 1e9;
    col = gcSky(rd);
  }
  // aerial haze, and steady light shafts slanting through it
  float fog = 1.0 - exp(-max(min(tt, 400.0) - 10.0, 0.0) * 0.008);
  if (tt < 1e8) col = mix(col, gcHaze(rd), fog);
  vec3 L = sunDir();
  vec3 sx = normalize(cross(L, vec3(0.0, 1.0, 0.0)));
  float shaft = smoothstep(0.45, 0.8, noise(vec2(dot(rd, sx) * 22.0 + uTime * 0.05, 0.5)));
  col += vec3(1.0, 0.95, 0.8) * shaft * 0.16 * pow(max(dot(rd, L), 0.0), 2.0) * (tt < 1e8 ? min(fog * 1.5, 1.0) : 0.35);
  col = cfRoll(col);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.2);
  col *= 1.0 - 0.22 * dot(q, q);
  col *= 1.0 + 0.03 * swell;
  gl_FragColor = vec4(cfRoll(col), 1.0);
}
` };
