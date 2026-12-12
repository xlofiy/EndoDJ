import type { Scene } from '../scene';

/** Floating Islands: grassy sky islands with waterfalls into a sea of cloud, glossy bubbles, a slow glide */
export const FLOATING_ISLANDS: Scene = { id: 'islands', name: 'Floating Islands', glsl: `
const float FI_CELL = 30.0;
/* the island of a 30x30 cell: centre xyz, radius w (w = 0: no island). Kept 5+ units from the cell edges. */
vec4 fiIsland(vec2 cell) {
  float k = hash(cell + 0.37);
  float R = 3.8 + 2.7 * hash(cell + 1.9);
  vec3 c = vec3((cell.x + 0.5) * FI_CELL + (hash(cell + 4.2) - 0.5) * 4.0,
                (hash(cell + 7.1) - 0.5) * 9.0 + sin(uTime * 0.5 + k * 6.28) * 0.6 + uBass * (0.6 + k) + uPulse * 0.25,
                (cell.y + 0.5) * FI_CELL + (hash(cell + 2.6) - 0.5) * 6.0);
  return vec4(c, k > 0.15 ? R : 0.0);
}
float fiSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
/* distance to the island in p's cell; mat: 0 grass/rock, 1 tree canopy */
float fiMap(vec3 p, out float mat) {
  vec2 cell = floor(p.xz / FI_CELL);
  vec4 I = fiIsland(cell);
  vec2 cp = p.xz - cell * FI_CELL;
  float edge = min(min(cp.x, FI_CELL - cp.x), min(cp.y, FI_CELL - cp.y)) + 4.5; // never step into a neighbour's island
  mat = 0.0;
  if (I.w <= 0.0) return edge;
  float R = I.w;
  vec3 q = p - I.xyz;
  float top = (length(q / vec3(R, 0.28 * R, R)) - 1.0) * 0.28 * R - noise(q.xz * 0.5) * 0.35;
  float H = 1.7 * R;
  float rc = R * 0.92 * clamp(1.0 + q.y / H, 0.0, 1.0);
  float cone = max(length(q.xz) - rc, max(q.y, -q.y - H)) * 0.6;
  cone += (noise(vec2(q.x + q.z, q.y) * 0.7) - 0.5) * 0.9;
  float d = fiSmin(top, cone, 1.2);
  vec3 tc = q - vec3((hash(cell + 3.3) - 0.5) * R * 0.8, 0.28 * R + 1.1, (hash(cell + 5.5) - 0.5) * R * 0.8);
  float tree = length(tc) - 1.3 - noise(tc.xy * 2.0 + tc.z) * 0.25;
  if (tree < d) { d = tree; mat = 1.0; }
  return min(d, edge);
}
vec3 fiNormal(vec3 p) {
  vec2 e = vec2(0.03, -0.03);
  float m;
  return normalize(e.xyy * fiMap(p + e.xyy, m) + e.yyx * fiMap(p + e.yyx, m) + e.yxy * fiMap(p + e.yxy, m) + e.xxx * fiMap(p + e.xxx, m));
}
/* the sea of cloud far below */
vec3 fiCloudSea(vec3 ro, vec3 rd, out float tc) {
  tc = (-26.0 - ro.y) / rd.y;
  vec2 p = ro.xz + rd.xz * tc;
  float f = fbm(p * 0.03 + vec2(uTime * 0.02, 0.0));
  float lit = smoothstep(0.3, 0.8, fbm(p * 0.03 + vec2(uTime * 0.02, 0.0) + sunDir().xz * 0.08) - f + 0.5);
  vec3 col = mix(vec3(0.3, 0.6, 0.92), vec3(1.0), smoothstep(0.4, 0.68, f));
  return col * (0.75 + 0.35 * lit);
}

void main() {
  vec2 q = uv();
  float t = uTime;
  vec3 ro = vec3(sin(t * 0.09) * 1.5, 3.0 + sin(t * 0.17) * 2.5, t * 3.0);
  vec3 ta = ro + vec3(sin(t * 0.09 + 1.0) * 4.0, -1.2, 12.0);
  mat3 cam = lookAt(ro, ta);
  vec3 rd = cam * normalize(vec3(q, 1.5));
  vec3 sun = sunDir();
  vec3 haze = vec3(0.8, 0.92, 1.0);

  vec3 col = clouds(ro, rd, aeroSky(rd));
  float tSea = 1e9;
  if (rd.y < 0.0) {
    vec3 sea = fiCloudSea(ro, rd, tSea);
    col = mix(sea, haze, 1.0 - exp(-tSea * 0.005));
  }
  col = mix(col, haze, exp(-abs(rd.y) * 14.0) * 0.6); // bright horizon band

  // --- islands ---
  float d = 0.5, mat = 0.0;
  bool hit = false;
  for (int i = 0; i < 90; i++) {
    float h = fiMap(ro + rd * d, mat);
    if (h < 0.004 * d) { hit = true; break; }
    d += h * 0.85;
    if (d > 140.0) break;
  }
  float tI = hit ? d : 1e9;
  if (hit) {
    vec3 p = ro + rd * d;
    vec3 n = fiNormal(p);
    vec4 I = fiIsland(floor(p.xz / FI_CELL));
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
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    col += vec3(0.6, 0.85, 1.0) * fres * 0.35; // Aero rim light
    col += pow(max(dot(r, sun), 0.0), 40.0) * (mat > 0.5 ? 0.7 : 0.25); // glossy canopy
    col = mix(col, haze, 1.0 - exp(-d * 0.008));
  }

  // --- waterfalls: shimmering sheets pouring off the rim facing the flight path ---
  vec2 c0 = floor(ro.xz / FI_CELL);
  for (int j = 0; j < 4; j++) {
    for (int s = 0; s < 2; s++) {
      vec2 cell = vec2(s == 0 ? -1.0 : 0.0, c0.y + float(j));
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
      float streak = noise(vec2(dz * 2.5 + I.x, drop * 0.2 - t * (2.5 + uHigh * 2.0)));
      float a = smoothstep(w + drop * 0.04, w * 0.6, dz) * exp(-drop * 0.045) * (0.6 + 0.4 * streak);
      vec3 wc = mix(vec3(0.55, 0.88, 1.0), vec3(1.0), streak * (0.7 + 0.5 * uHigh));
      wc += pow(streak, 6.0) * 0.6 * (1.0 + uPulse * 0.5); // glints
      col = mix(col, mix(wc, haze, 1.0 - exp(-tw * 0.008)), clamp(a, 0.0, 0.9));
    }
  }

  // --- glossy bubbles drifting up past the camera ---
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    vec2 h = vec2(fi, 3.0);
    vec3 bc = vec3(ro.x + (hash(h) - 0.5) * 16.0,
                   ro.y - 6.0 + mod(hash(h + 1.0) * 14.0 + t * (0.4 + hash(h + 2.0) * 0.4), 14.0),
                   ro.z + 3.0 + mod(hash(h + 3.0) * 40.0 - ro.z, 40.0)); // fixed in the world, wrapping ahead of the camera
    bc.x += sin(t * 0.7 + fi) * 0.8;
    float r = (0.35 + 0.5 * hash(h + 4.0)) * (1.0 + 0.25 * uBass + 0.1 * uPulse);
    vec3 oc = ro - bc;
    float b = dot(oc, rd), hh = b * b - dot(oc, oc) + r * r;
    if (hh <= 0.0) continue;
    float tb = -b - sqrt(hh);
    if (tb <= 0.0 || tb > tI) continue;
    vec3 n = (ro + rd * tb - bc) / r;
    vec3 rr = reflect(rd, n);
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 2.0);
    vec3 film = mix(vec3(1.0), hue2rgb(uHue + fres * 0.6 + n.y * 0.2), 0.35); // thin-film tint
    col = col * (1.0 - 0.6 * fres) + film * aeroSky(rr) * fres * 0.9 + pow(max(dot(rr, sun), 0.0), 80.0) * 2.0;
  }

  col *= 1.0 + uPulse * 0.06;
  gl_FragColor = vec4(col, 1.0);
}
` };
