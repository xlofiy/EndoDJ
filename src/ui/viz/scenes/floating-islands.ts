import type { Scene } from '../scene';

/** Floating Islands: grassy sky islands with waterfalls into a sea of cloud, glossy bubbles, a slow glide */
export const FLOATING_ISLANDS: Scene = { id: 'islands', name: 'Floating Islands', glsl: `
const float FI_CELL = 30.0;
float fiSw; // a slow swell, half a beat wide, from the beat phase (continuous, also in Calm mode)
/* the island of a 30x30 cell: centre xyz, radius w (w = 0: no island). Kept 5+ units from the cell edges. */
vec4 fiIsland(vec2 cell) {
  float k = hash(cell + 0.37);
  float R = 3.8 + 2.7 * hash(cell + 1.9);
  vec3 c = vec3((cell.x + 0.5) * FI_CELL + (hash(cell + 4.2) - 0.5) * 4.0,
                (hash(cell + 7.1) - 0.5) * 9.0 + sin(uTime * 0.5 + k * 6.28) * 0.6 + uBass * (0.6 + k) + fiSw * 0.15,
                (cell.y + 0.5) * FI_CELL + (hash(cell + 2.6) - 0.5) * 6.0);
  return vec4(c, k > 0.15 ? R : 0.0);
}
float sq4(float x) { x *= x; x *= x; x *= x; x *= x; return x * x; } // ^32, the bubbles' tight glint
float fiSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
/* distance to the island in p's cell; mat: 0 grass/rock, 1 tree canopy */
float fiMapI(vec3 p, vec2 cell, vec4 I, out float mat) {
  vec2 cp = p.xz - cell * FI_CELL;
  float edge = min(min(cp.x, FI_CELL - cp.x), min(cp.y, FI_CELL - cp.y)) + 4.5; // never step into a neighbour's island
  mat = 0.0;
  if (I.w <= 0.0) return edge;
  float R = I.w;
  vec3 q = p - I.xyz;
  // bounding box (noise margins included): far away, step to it without any noise
  float bb = max(length(q.xz) - R - 1.6, max(q.y - 0.28 * R - 3.0, -q.y - 1.7 * R - 1.5));
  if (bb > 1.0) return min(bb, edge);
  float top = (length(q / vec3(R, 0.28 * R, R)) - 1.0) * 0.28 * R - noise(q.xz * 0.5) * 0.35;
  float H = 1.7 * R;
  float rc = R * 0.92 * clamp(1.0 + q.y / H, 0.0, 1.0);
  float cone = max(length(q.xz) - rc, max(q.y, -q.y - H)) * 0.6;
  cone += (noise(vec2(q.x + q.z, q.y) * 0.7) - 0.5) * 0.9;
  float d = fiSmin(top, cone, 1.2);
  vec3 tc = q - vec3((hash(cell + 3.3) - 0.5) * R * 0.8, 0.28 * R + 1.1, (hash(cell + 5.5) - 0.5) * R * 0.8);
  float tree = length(tc) - 1.3;
  if (tree < 0.5) tree -= noise(tc.xy * 2.0 + tc.z) * 0.25; // the lumpy canopy only up close
  if (tree < d) { d = tree; mat = 1.0; }
  return min(d, edge);
}
/* forward differences from h0, the distance at p already known from the march: 3 taps, not 4.
   A hit is 5+ units inside its cell, so the taps share the march's cell and island I. */
vec3 fiNormal(vec3 p, vec2 cell, vec4 I, float h0) {
  float m;
  return normalize(vec3(fiMapI(p + vec3(0.03, 0.0, 0.0), cell, I, m), fiMapI(p + vec3(0.0, 0.03, 0.0), cell, I, m), fiMapI(p + vec3(0.0, 0.0, 0.03), cell, I, m)) - h0);
}
/* the sea of cloud far below */
vec3 fiCloudSea(vec3 ro, vec3 rd, out float tc) {
  tc = (-26.0 - ro.y) / rd.y;
  vec2 p = ro.xz + rd.xz * tc;
  vec2 w = p * 0.03 + vec2(uTime * 0.02, 0.0);
  float f = fbm3(w) + 0.047; // 3 octaves + the mean of the rest: a far sea of cloud needs no more
  float lit = smoothstep(0.3, 0.8, fbm3(w + sunDir().xz * 0.08) + 0.047 - f + 0.5);
  vec3 col = mix(vec3(0.3, 0.6, 0.92), vec3(1.0), smoothstep(0.4, 0.68, f));
  return col * (0.75 + 0.35 * lit);
}

void main() {
  vec2 q = uv();
  float t = uTime;
  fiSw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  vec3 ro = vec3(sin(t * 0.09) * 1.5, 3.0 + sin(t * 0.17) * 2.5, t * 3.0);
  vec3 ta = ro + vec3(sin(t * 0.09 + 1.0) * 4.0, -1.2, 12.0);
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, 1.5));
  vec3 sun = sunDir();
  vec3 haze = vec3(0.8, 0.92, 1.0);

  // --- islands: all of them lie in the slab y -18..12 ---
  float d = 0.5, mat = 0.0, h = 0.0;
  bool hit = false;
  float dEnd = min(140.0, rd.y > 0.0 ? (12.0 - ro.y) / rd.y : (-18.0 - ro.y) / rd.y);
  vec3 inv = 1.0 / (rd + vec3(1e-6));
  // walk the cells; sphere-trace only inside an island's bounding box (noise margins included).
  // The island, its box and the cell exit are worked out once per cell, not once per step.
  vec2 cell = vec2(-1e5);
  vec4 I = vec4(0.0);
  float tExit = 0.0, tA = 0.0, tB = 0.0;
  for (int i = 0; i < 64; i++) {
    if (d > dEnd) break;
    vec3 p = ro + rd * d;
    vec2 c = floor(p.xz / FI_CELL);
    if (c != cell) {
      cell = c;
      vec2 ex = ((cell + step(0.0, rd.xz)) * FI_CELL - ro.xz) * inv.xz;
      tExit = min(ex.x, ex.y) + 0.02;
      I = fiIsland(cell);
      float R = I.w;
      vec3 t1 = (I.xyz - vec3(R + 1.6, 1.7 * R + 1.5, R + 1.6) - ro) * inv, t2 = (I.xyz + vec3(R + 1.6, 0.28 * R + 3.0, R + 1.6) - ro) * inv;
      vec3 tn = min(t1, t2), tf = max(t1, t2);
      tA = max(max(tn.x, tn.y), tn.z); tB = min(min(tf.x, tf.y), tf.z);
      if (R <= 0.0 || tA >= tB || tA >= tExit) tB = -1.0; // no island box in this cell
    }
    if (tB > d) {
      if (d < tA) { d = tA; continue; }
      h = fiMapI(p, cell, I, mat);
      if (h < 0.005 * d) { hit = true; break; }
      d += h * 0.9;
    } else d = max(d, tExit);
  }
  float tI = hit ? d : 1e9;
  vec3 col;
  if (!hit) { // sky and sea of cloud only where no island covers them
    col = rd.y < 0.0 ? vec3(0.0) : clouds(ro, rd, aeroSky(rd));
    if (rd.y < 0.0) {
      float tSea;
      vec3 sea = fiCloudSea(ro, rd, tSea);
      col = mix(sea, haze, 1.0 - exp(-tSea * 0.005));
    }
    col = mix(col, haze, exp(-abs(rd.y) * 14.0) * 0.6); // bright horizon band
    float sb = max(dot(rd, sun), 0.0); sb *= sb; sb *= sb; sb *= sb;
    col += vec3(1.0, 0.9, 0.72) * sb * 0.14; // soft sun bloom through the haze
  } else {
    vec3 p = ro + rd * d;
    vec3 n = fiNormal(p, cell, I, h);
    vec3 lq = p - I.xyz;
    float dif = max(dot(n, sun), 0.0);
    float sky = 0.5 + 0.5 * n.y;
    vec3 alb;
    if (mat > 0.5) alb = vec3(0.2, 0.62, 0.15) * (0.8 + 0.4 * noise(p.xy * 3.0));
    else {
      float strata = 0.5 + 0.5 * sin(lq.y * 2.2 + noise(p.xz * 0.6) * 2.0);
      vec3 rock = mix(vec3(0.78, 0.45, 0.28), vec3(0.95, 0.75, 0.5), strata);
      vec3 grass = mix(vec3(0.25, 0.65, 0.21), vec3(0.61, 0.88, 0.36), noise(p.xz * 0.8) * 0.8 + 0.2);
      alb = mix(rock, grass, smoothstep(0.55, 0.8, n.y) * smoothstep(-1.2, -0.3, lq.y));
    }
    col = alb * (0.35 * sky + 1.0 * dif + vec3(0.3, 0.42, 0.55) * max(-n.y, 0.0)) + vec3(0.03, 0.06, 0.1); // bounce light from the clouds below
    vec3 r = reflect(rd, n);
    float f1 = 1.0 - max(dot(-rd, n), 0.0), f2 = f1 * f1, fres = f2 * f2;
    col += vec3(0.6, 0.85, 1.0) * fres * 0.4; // Aero rim light
    float g = max(dot(r, sun), 0.0), g2 = g * g, g8 = g2 * g2; g8 *= g8;
    col += g8 * g8 * g8 * g2 * g2 * (mat > 0.5 ? 0.7 : 0.25) ; // glossy canopy, ~^28 by multiplying
    col = mix(col, haze, 1.0 - exp(-d * 0.011)); // ~80% haze at the 140 march limit: islands fade in, no pop
  }

  // --- waterfalls: shimmering sheets pouring off the rim facing the flight path ---
  vec2 c0 = floor(ro.xz / FI_CELL);
  for (int j = 0; j < 4; j++) {
    for (int s = 0; s < 2; s++) {
      vec2 cell = vec2(s == 0 ? -1.0 : 0.0, c0.y + float(j));
      // skip the cell, before any hashing, when the ray misses the sheet's slab: from the island ranges below, the
      // sheet stands at z 5.5..15 into its row, x -22.5..-3.5 (cell -1; mirrored for 0) even 100 units down
      vec2 tz = ((cell.y * FI_CELL + vec2(5.5, 15.0)) - ro.z) / rd.z, xab = ro.x + rd.x * tz;
      float xlo = s == 0 ? -22.5 : 3.5;
      if (max(xab.x, xab.y) < xlo || min(xab.x, xab.y) > xlo + 19.0 || min(tz.x, tz.y) > tI) continue;
      vec4 I = fiIsland(cell);
      if (I.w <= 0.0) continue;
      // a sheet facing the camera, off the near rim, nudged toward the flight path
      float ox = -sign(I.x) * I.w * (0.2 + 0.3 * hash(cell + 8.8));
      float pz = I.z - sqrt(I.w * I.w - ox * ox) * 0.97;
      float tw = (pz - ro.z) / rd.z;
      if (tw <= 0.0 || tw > tI) continue;
      vec3 p = ro + rd * tw;
      float w = 0.8 + I.w * 0.18;
      float dz = abs(p.x - I.x - ox);
      float drop = I.y + 0.15 * I.w - p.y;
      if (drop < 0.0 || dz > w + drop * 0.04) continue;
      float streak = noise(vec2(dz * 2.5 + I.x, drop * 0.2 - t * 3.2 - uHigh * 0.5));
      float a = smoothstep(w + drop * 0.04, w * 0.6, dz) * exp(-drop * 0.045) * (0.6 + 0.4 * streak);
      vec3 wc = mix(vec3(0.55, 0.88, 1.0), vec3(1.0), streak * (0.7 + 0.5 * uHigh));
      float s3 = streak * streak * streak;
      wc += s3 * s3 * 0.7; // glints (steady)
      col = mix(col, mix(wc, haze, 1.0 - exp(-tw * 0.008)), clamp(a, 0.0, 0.9));
    }
  }

  // --- glossy bubbles drifting up past the camera ---
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    vec4 k = fract(fi * vec4(0.61803, 0.75488, 0.56984, 0.43016) + vec4(0.13, 0.31, 0.57, 0.83)); // low-discrepancy, no hash: runs on every pixel
    vec3 bc = vec3(ro.x + (k.x - 0.5) * 16.0,
                   ro.y - 6.0 + mod(k.y * 14.0 + t * (0.4 + k.z * 0.4), 14.0),
                   ro.z + 3.0 + mod(k.w * 40.0 - ro.z, 40.0)); // fixed in the world, wrapping ahead of the camera
    bc.x += sin(t * 0.7 + fi) * 0.8;
    float r = (0.35 + 0.5 * fract(k.x * 7.3 + k.z)) * (1.0 + 0.25 * uBass + 0.05 * fiSw);
    vec3 oc = ro - bc;
    float b = dot(oc, rd), hh = b * b - dot(oc, oc) + r * r;
    if (hh <= 0.0) continue;
    float tb = -b - sqrt(hh);
    if (tb <= 0.0 || tb > tI) continue;
    vec3 n = (ro + rd * tb - bc) / r;
    vec3 rr = reflect(rd, n);
    float fr1 = 1.0 - max(dot(-rd, n), 0.0), fres = fr1 * fr1;
    vec3 film = mix(vec3(1.0), hue2rgb(uHue + fres * 0.6 + n.y * 0.2), 0.35); // thin-film tint
    col = col * (1.0 - 0.6 * fres) + film * aeroSky(rr) * fres * 0.9 + sq4(max(dot(rr, sun), 0.0)) * 2.0 * vec3(1.0, 0.97, 0.9); // bubble glint
  }

  col = max(col * (1.0 + fiSw * 0.025), 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(col, 1.0);
}
` };
