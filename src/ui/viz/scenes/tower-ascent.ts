import type { Scene } from '../scene';

/** Tower Ascent: a worm's-eye flight straight up a shaft between glass towers, through chrome hoops, toward a
 *  sun starburst at the top. The camera stays on the shaft axis; every tower lies outside an empty cylinder. */
export const TOWER_ASCENT: Scene = { id: 'ascent', name: 'Tower Ascent', glsl: `
const float TA_R = 4.0;       // clear radius around the camera axis: no tower face is closer
const float TA_FLOOR = 2.5;   // storey height
const float TA_HOOP = 16.0;   // hoop spacing
const float TA_HR = 2.0;      // hoop major radius (camera passes through the hole, 1.8 clear)
const float TA_HT = 0.17;     // hoop tube radius
const float TA_WRAP = 240.0;  // the world repeats every 240 units up: camera height wraps without a seam

vec3 taSun() { return normalize(vec3(0.07, 1.0, 0.04)); }

/* sky seen up the shaft: blue walls of air, pale near the zenith, a white-hot sun */
vec3 taSky(vec3 rd) {
  float e = clamp(rd.y, 0.0, 1.0);
  vec3 col = mix(vec3(0.17, 0.36, 0.70), vec3(0.62, 0.79, 0.95), smoothstep(0.55, 0.98, e));
  float s = max(dot(rd, taSun()), 0.0);
  col += vec3(0.85, 0.92, 1.0) * pow(s, 40.0) * (0.5 + 0.4 * uBass);
  col += vec3(1.0, 0.98, 0.92) * pow(s, 900.0) * 4.0;
  return col;
}
/* what glass reflects: low rays see the towers across the shaft, high rays see the sky */
vec3 taEnv(vec3 r) {
  vec3 other = mix(vec3(0.05, 0.10, 0.22), vec3(0.24, 0.42, 0.68), smoothstep(0.2, 0.75, r.y));
  return mix(other, taSky(r), smoothstep(0.62, 0.93, r.y));
}

/* infinite vertical prisms: 2D ray vs box / circle in xz. Returns entry t, writes the normal */
float taBox(vec2 o, vec2 d, vec2 c, vec2 h, out vec2 n) {
  vec2 id = 1.0 / d;
  vec2 t1 = (c - h - o) * id, t2 = (c + h - o) * id;
  vec2 tn = min(t1, t2), tf = max(t1, t2);
  float tN = max(tn.x, tn.y), tF = min(tf.x, tf.y);
  n = tn.x > tn.y ? vec2(-sign(d.x), 0.0) : vec2(0.0, -sign(d.y));
  return (tN < tF && tN > 0.0) ? tN : 1e9;
}
float taCyl(vec2 o, vec2 d, vec2 c, float r, out vec2 n) {
  vec2 oc = o - c;
  float a = dot(d, d), b = dot(oc, d), h = b * b - a * (dot(oc, oc) - r * r);
  if (h < 0.0) return 1e9;
  float t = (-b - sqrt(h)) / a;
  n = normalize(oc + d * t);
  return t > 0.0 ? t : 1e9;
}
vec2 taRot(vec2 p, float k) { // rotate by k quarter turns
  return k < 0.5 ? p : k < 1.5 ? vec2(-p.y, p.x) : k < 2.5 ? -p : vec2(p.y, -p.x);
}

/* the hoops: one torus repeated up the axis */
float taHoopSd(vec3 p) {
  float y = mod(p.y - TA_HOOP * 0.5, TA_HOOP) - TA_HOOP * 0.5;
  return length(vec2(length(p.xz) - TA_HR, y)) - TA_HT;
}

void main() {
  vec2 q = uv();
  float t = uTime;
  float camY = mod(t * 5.3, TA_WRAP);
  float yaw = t * 0.1047 + 0.6;                    // one turn a minute about the axis
  float pitch = 1.19 + 0.09 * sin(t * 0.13);        // 63..73 degrees up: the sun stays in the top of the frame
  vec3 ro = vec3(0.0, camY, 0.0);                   // always on the axis
  vec3 fwd = vec3(cos(pitch) * cos(yaw), sin(pitch), cos(pitch) * sin(yaw));
  mat3 cam = lookAt(ro, ro + fwd);
  float focal = 0.78 * (1.0 - 0.04 * uPulse);       // a small lens punch on the beat
  vec3 rd = cam * normalize(vec3(q, focal));

  // --- towers: 4 kinds, each in 4 rotated copies; all keep out of the clear cylinder ---
  vec2 o = ro.xz, d = rd.xz + vec2(1e-5);
  float tT = 1e9; vec2 nT = vec2(1.0, 0.0); vec3 face = vec3(0.0); // face: centre-projected u origin, half width, tower id
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float j = hash(vec2(fk, 3.7));
    vec2 n; float tt;
    // A: a slab whose inner face is the shaft wall, x from R
    vec2 cA = taRot(vec2(TA_R + 3.5, 1.0), fk), hA = abs(taRot(vec2(3.5, 2.6), fk));
    tt = taBox(o, d, cA, hA, n);
    if (tt < tT) { tT = tt; nT = n; face = vec3(cA.x + cA.y, 0.0, fk * 4.0); }
    // B: a round glass tower in the corner
    vec2 cB = taRot(vec2(8.5, 9.0), fk);
    tt = taCyl(o, d, cB, 2.2 + j * 0.6, n);
    if (tt < tT) { tT = tt; nT = n; face = vec3(0.0, 1.0, fk * 4.0 + 1.0); }
    // C and D: farther slabs, jittered per quadrant
    vec2 cC = taRot(vec2(17.0 + j * 3.0, 4.5), fk), hC = abs(taRot(vec2(3.0, 3.5 + j), fk));
    tt = taBox(o, d, cC, hC, n);
    if (tt < tT) { tT = tt; nT = n; face = vec3(0.0, 0.0, fk * 4.0 + 2.0); }
    vec2 cD = taRot(vec2(15.0 + j * 2.0, 15.5), fk), hD = vec2(2.4);
    tt = taBox(o, d, cD, hD, n);
    if (tt < tT) { tT = tt; nT = n; face = vec3(0.0, 0.0, fk * 4.0 + 3.0); }
  }

  // --- hoops: short march, stopped by the towers ---
  float tH = 1e9, h = 0.3;
  float hMax = min(tT, 90.0);
  for (int i = 0; i < 44; i++) {
    float sd = taHoopSd(ro + rd * h);
    if (sd < 0.002 * h) { tH = h; break; }
    h += sd;
    if (h > hMax) break;
  }

  vec3 col;
  float tHit = min(tT, tH);
  if (tH < tT) {
    // chrome hoop
    vec3 p = ro + rd * tH;
    vec2 rr = normalize(p.xz);
    float yC = (floor((p.y - TA_HOOP * 0.5) / TA_HOOP) + 1.0) * TA_HOOP;
    vec3 n = normalize(p - vec3(rr.x * TA_HR, yC, rr.y * TA_HR));
    vec3 r = reflect(rd, n);
    vec3 env = r.y > 0.0 ? taEnv(r) * 1.2 : mix(vec3(0.45, 0.60, 0.80), vec3(0.22, 0.36, 0.58), -r.y);
    float fres = 0.6 + 0.4 * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
    col = mix(vec3(0.85, 0.89, 0.95), env, fres) * (0.75 + 0.35 * smoothstep(-0.6, 0.6, n.y));
    col += vec3(0.8, 0.95, 1.0) * pow(1.0 - abs(dot(rd, n)), 4.0) * 0.5; // glossy rim
    col += vec3(1.0) * pow(max(dot(r, taSun()), 0.0), 80.0) * (1.5 + 2.0 * uHigh);
    // the next hoop above takes the beat: a light runs round it from both sides
    float ph = clamp(-log(max(uPulse, 0.002)) / 5.0, 0.0, 1.0);
    float kNext = floor(camY / TA_HOOP) + 1.0;          // hoops sit at whole multiples of the spacing
    float isNext = step(abs(yC / TA_HOOP - kNext), 0.5);
    float a = abs(atan(rr.y, rr.x) - atan(fwd.z, fwd.x) + 3.14159);
    a = abs(mod(a, 6.28318) - 3.14159);              // angle from the point nearest the view
    col += vec3(0.55, 0.95, 1.0) * isNext * step(0.002, uPulse) * smoothstep(0.5, 0.0, abs(a - ph * 3.14159)) * 1.6;
    col += vec3(0.4, 0.8, 1.0) * isNext * uPulse * 0.35;
  } else if (tT < 1e8) {
    // glass curtain wall
    vec3 p = ro + rd * tT;
    vec3 n = vec3(nT.x, 0.0, nT.y);
    vec3 tng = vec3(-n.z, 0.0, n.x);
    float u = face.y > 0.5 ? atan(n.z, n.x) * 4.0 : dot(p.xz, tng.xz);
    float id = face.z;
    float tint = hash(vec2(id, 1.3));
    float fy = p.y / TA_FLOOR;
    vec2 cell = vec2(floor(u / 0.7), mod(floor(fy * 2.0), TA_WRAP / TA_FLOOR * 2.0));
    vec2 f = vec2(fract(u / 0.7), fract(fy * 2.0));
    float hp = hash(cell + id * 17.0);
    // each pane is set at a slightly different angle: the broken reflections of a real curtain wall
    vec3 np = normalize(n + tng * (hp - 0.5) * 0.18 + vec3(0.0, (hash(cell + 5.1) - 0.5) * 0.12, 0.0));
    vec3 r = reflect(rd, np);
    float fres = 0.35 + 0.65 * pow(1.0 - max(dot(-rd, np), 0.0), 4.0);
    vec3 glass = mix(vec3(0.05, 0.09, 0.19), mix(vec3(0.17, 0.35, 0.62), vec3(0.08, 0.42, 0.50), step(0.7, tint)), 0.6);
    col = mix(glass, taEnv(r) * (1.0 + 0.25 * uBass), fres);
    // mullions and floor plates
    float plate = smoothstep(0.80, 0.83, fract(fy)) * (1.0 - smoothstep(0.97, 0.995, fract(fy)));
    float mul = max(max(smoothstep(0.07, 0.0, f.x), smoothstep(0.93, 1.0, f.x)), max(smoothstep(0.05, 0.0, f.y), plate));
    vec3 frame = mix(vec3(0.55, 0.68, 0.85), vec3(0.88, 0.94, 1.0), smoothstep(0.4, 0.9, rd.y));
    // "data" shimmer: random panes light up pale cyan with the mids
    float lit = step(1.0 - 0.025 - 0.07 * uMid, hash(cell * 1.37 + vec2(floor(uTime * 3.0 + hp * 7.0), id)));
    col += vec3(0.45, 0.85, 1.0) * lit * (1.0 - mul) * (0.35 + 0.4 * uMid);
    float spark = step(0.985 - 0.02 * uHigh, hash(cell + floor(uTime * 8.0) + 3.3)) * uHigh;
    col = mix(col, frame + spark * 1.5, mul * 0.85);
    // aerial haze toward the sky
    col = mix(col, vec3(0.6, 0.77, 0.93), 1.0 - exp(-tT * 0.012));
  } else {
    col = taSky(rd);
  }

  // --- lens: a starburst round the sun, a halo and a few ghosts, drawn over everything ---
  vec3 sc = taSun() * cam;                          // sun in camera space (row-vector product = transpose)
  vec2 sp = sc.xy / sc.z * focal;
  vec2 dv = q - sp;
  float r = length(dv), ang = atan(dv.y, dv.x);
  float spokes = pow(0.5 + 0.5 * cos(ang * 6.0 + 0.3), 18.0) + 0.7 * pow(0.5 + 0.5 * cos(ang * 5.0 + 1.9 + uTime * 0.05), 30.0);
  spokes += 0.35 * pow(0.5 + 0.5 * cos(ang * 17.0 + 0.7), 6.0);
  float reach = 0.55 + 0.45 * uBass + 0.25 * uPulse;
  float open = tHit > 1e8 ? 1.0 : 0.55;              // the flare is brightest in open sky
  col += vec3(0.9, 0.95, 1.0) * spokes * exp(-r / reach * 2.6) * (0.45 + 0.35 * uPulse) * open;
  col += vec3(0.85, 0.92, 1.0) * exp(-r * r * 14.0) * (0.25 + 0.3 * uBass);
  col += vec3(1.0) * smoothstep(0.05, 0.0, r) * 1.2;
  // a thin rainbow ring and three ghosts toward the frame centre
  col += hue2rgb(fract(r * 2.5 + 0.1)) * smoothstep(0.03, 0.0, abs(r - 0.42)) * 0.12;
  for (int g = 1; g < 4; g++) {
    float fg = float(g);
    vec2 gp = sp * (1.0 - fg * 0.55);
    float gr = 0.03 + 0.025 * fg;
    col += mix(vec3(0.5, 0.9, 1.0), vec3(0.6, 1.0, 0.7), fract(fg * 0.37)) * smoothstep(gr, gr * 0.6, length(q - gp)) * 0.08;
  }

  col *= 1.0 - 0.25 * dot(q, q);                    // vignette
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.92)), 1.0);
}
` };
