import type { Scene } from '../scene';

/** Sliced Globe: a giant glossy glass sphere cut into five slices that hold water and floating leaves; the
 *  slices part with the bass and turn on the beat, in front of a radial zoom burst. */
export const SLICED_GLOBE: Scene = { id: 'globe', name: 'Sliced Globe', glsl: `
const float SG_FOCAL = 0.85;
mat3 sgCam;

/* the radial burst behind the globe: a 2D function of where a direction lands on screen */
vec3 sgBurst(vec3 dir) {
  vec3 d = dir * sgCam;                       // world to camera space (row-vector product)
  vec2 s = d.xy / max(d.z, 0.05) * SG_FOCAL;
  float r = length(s), a = atan(s.y, s.x);
  float z = log(r + 0.02) * 2.0 - uTime * 0.85;   // streaks rush outward (the scene clock speeds up with the music)
  float st = noise(vec2(a * 38.0, z)) * 0.6 + noise(vec2(a * 91.0 + 7.0, z * 1.7)) * 0.4;
  vec3 col = mix(vec3(0.97, 0.99, 1.0), vec3(0.52, 0.75, 0.92), smoothstep(0.0, 0.7, r));
  col = mix(col, vec3(0.27, 0.56, 0.86), smoothstep(0.7, 1.3, r) * 0.6);
  col += vec3(0.9, 0.96, 1.0) * smoothstep(0.45, 0.85, st) * (0.2 + 0.2 * uMid + 0.2 * uBass) * smoothstep(0.1, 0.5, r);
  col += vec3(1.0) * exp(-r * r * 16.0) * 0.25;  // steady white core: a light that flashes on the beat looks wrong
  return col;
}
/* glossy studio reflections: the burst plus two soft-box highlights that follow the camera */
vec3 sgEnv(vec3 r) {
  vec3 col = sgBurst(r) * 0.8;
  vec3 c = r * sgCam;
  col += vec3(1.0) * smoothstep(0.80, 0.86, dot(c, normalize(vec3(-0.45, 0.6, -0.65)))) * 1.3;
  col += vec3(0.85, 0.95, 1.0) * smoothstep(0.90, 0.94, dot(c, normalize(vec3(0.6, -0.35, -0.7)))) * 0.6;
  return col;
}
/* ray vs a sphere at the origin of radius r and the slab lo < y < hi: entry/exit t, and which face */
vec2 sgSlice(vec3 ro, vec3 rd, float r, float lo, float hi, out float capIn, out float capOut) {
  capIn = 0.0; capOut = 0.0;
  float b = dot(ro, rd), h = b * b - dot(ro, ro) + r * r;
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h);
  float s0 = -b - h, s1 = -b + h;
  float iy = 1.0 / (abs(rd.y) > 1e-5 ? rd.y : 1e-5);
  float p0 = (lo - ro.y) * iy, p1 = (hi - ro.y) * iy;
  float pn = min(p0, p1), pf = max(p0, p1);
  if (pn > s0) capIn = 1.0;
  if (pf < s1) capOut = 1.0;
  return vec2(max(s0, pn), min(s1, pf));
}
/* a leaf on the water: in slice-local xz, rotated with the slice */
float sgLeaf(vec2 p, float k, out float rib) {
  float m = 0.0; rib = 0.0;
  for (int j = 0; j < 2; j++) {
    vec2 hj = vec2(k, float(j) * 3.1);
    vec2 c = (vec2(hash(hj), hash(hj + 1.7)) - 0.5) * 0.8;
    float a = hash(hj + 4.2) * 6.28;
    vec2 l = mat2(cos(a), sin(a), -sin(a), cos(a)) * (p - c);
    float L = 0.2 + 0.1 * hash(hj + 2.9);
    float u = l.x / L;
    float w = 0.42 * L * pow(max(1.0 - u * u, 0.0), 0.75);
    float leaf = step(abs(u), 1.0) * smoothstep(w, w - 0.008, abs(l.y));
    m = max(m, leaf);
    rib = max(rib, leaf * smoothstep(0.008, 0.0, abs(l.y)) * step(u, 0.9));
  }
  return m;
}

void main() {
  vec2 q = uv();
  float t = uTime;
  float el = 0.13 + 0.39 * sin(t * 0.11);                 // -15 .. +30 degrees
  float az = t * 0.13;
  vec3 ro = 3.2 * vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));   // 3.2 radii out: clear of everything
  sgCam = lookAt(ro, vec3(0.0));
  vec3 rd = sgCam * normalize(vec3(q, SG_FOCAL));

  float gap = 0.03 + 0.12 * clamp(uBass, 0.0, 1.0);       // per-slice offset: at most 0.6 in total
  // beat turn: a step each beat, alternate slices in opposite directions, eased over 0.6 of a beat
  float ph = max(-log(max(uPulse, 0.002)) / 5.0, 0.0); // no upper clamp: Calm's x0.3 pulse only shifts it, still continuous
  float bc = uBeat + ph;                               // a continuous beat clock
  float turn = (floor(bc) - 1.0 + smoothstep(0.0, 0.6, fract(bc))) * 0.55;

  vec3 acc = vec3(0.0), T = vec3(1.0);
  float tFirst = 1e9; vec3 nFirst = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float k = rd.y > 0.0 ? float(i) : 4.0 - float(i);     // slices stack in y: front to back is index order
    float off = (k - 2.0) * gap;
    float lo = -1.0 + 0.4 * k, hi = lo + 0.4;
    vec3 o = ro - vec3(0.0, off, 0.0);
    float cIn, cOut;
    vec2 tt = sgSlice(o, rd, 1.0, lo, hi, cIn, cOut);
    if (tt.x >= tt.y || tt.y < 0.0) continue;
    float spin = (mod(k, 2.0) < 0.5 ? 1.0 : -1.0) * (turn + t * 0.15) + k * 1.3;
    mat2 rot = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
    vec3 pe = o + rd * tt.x;
    if (tt.x < tFirst) { tFirst = tt.x; nFirst = cIn > 0.5 ? vec3(0.0, -sign(rd.y), 0.0) : pe; }

    // --- the entry face ---
    float rim = smoothstep(0.035, 0.015, sqrt(max(1.0 - pe.y * pe.y, 0.0)) - length(pe.xz));
    if (cIn > 0.5) {
      // a cut face: the bright glass edge round it, and a glass floor under each slice (the top is open)
      acc += T * vec3(0.92, 0.97, 1.0) * rim * 1.1;
      T *= 1.0 - rim;
      if (rd.y > 0.0) {
        float F = 0.06 + 0.5 * pow(1.0 - abs(rd.y), 5.0);
        acc += T * sgEnv(reflect(rd, vec3(0.0, -1.0, 0.0))) * F;
        T *= (1.0 - F) * vec3(0.82, 0.92, 0.98);
      }
    } else {
      vec3 n = pe;
      float F = 0.05 + 0.95 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
      vec3 env = sgEnv(reflect(rd, n));
      float edge = smoothstep(0.03, 0.0, min(pe.y - lo, hi - pe.y));  // glossy lip along the cuts
      float spark = step(0.995 - 0.012 * uHigh, hash(floor(pe.xz * 60.0) + floor(t * 6.0))) * edge * uHigh;
      float dark = smoothstep(0.2, 0.03, max(dot(-rd, n), 0.0));  // a crisp deep-blue outline, icon style
      acc += T * (env * F * (1.0 - 0.75 * dark) + vec3(0.07, 0.17, 0.32) * dark + vec3(0.88, 0.95, 1.0) * edge * 0.6 + spark * 2.0);
      T *= 1.0 - 0.85 * dark;
      // a faint printed meridian band shows the slice turning
      vec2 lr = rot * pe.xz;
      float band = smoothstep(0.08, 0.0, abs(atan(lr.y, lr.x) - 0.6)) * 0.25;
      acc += T * vec3(0.75, 0.9, 1.0) * band;
      // blue glass body, deeper toward the silhouette like a glossy icon
      float g = pow(1.0 - max(dot(-rd, n), 0.0), 1.5);
      acc += T * vec3(0.10, 0.42, 0.78) * (0.10 + 0.25 * g) * (1.0 - F);
      T *= (1.0 - F) * (1.0 - edge * 0.6) * mix(vec3(1.0), vec3(0.30, 0.62, 0.90), 0.3 + 0.55 * g);
    }

    if (k > 3.5) {
      // the top dome holds a slow cloud
      vec3 pm = o + rd * (0.5 * (tt.x + tt.y));
      vec2 cp = rot * pm.xz;
      float c = smoothstep(0.35, 0.75, fbm(cp * 2.2 + pm.y * 1.5 + vec2(t * 0.05, 0.0)));
      float a = c * clamp((tt.y - tt.x) * 1.2, 0.0, 0.9);
      acc += T * vec3(0.97, 0.99, 1.0) * a;
      T *= 1.0 - a;
    } else {
      // --- water inside, filled to a level that rises with the mids ---
      float wy = lo + 0.03 + 0.37 * (0.42 + 0.18 * clamp(uMid, 0.0, 1.0));
      float wIn, wOut;
      vec2 tw = sgSlice(o, rd, 0.955, lo + 0.03, wy, wIn, wOut);
      tw.x = max(tw.x, tt.x);
      if (tw.x < tw.y) {
        vec3 pw = o + rd * tw.x;
        float topIn = wIn * step(rd.y, 0.0);      // looking down onto the meniscus
        float topOut = wOut * step(0.0, rd.y);    // looking up at it from inside the water
        if (topIn + topOut > 0.5) {
          vec3 pt = o + rd * (topIn > 0.5 ? tw.x : tw.y);
          float rr = length(pt.xz) + 1e-3;
          float A = 0.002 + 0.005 * uMid + 0.003 * (0.5 + 0.5 * cos(6.2832 * ph));
          float dh = A * 34.0 * cos(rr * 34.0 - t * 5.0) * exp(-rr * 1.2);
          vec3 wn = normalize(vec3(-pt.x / rr * dh, 1.0, -pt.z / rr * dh));
          float rib;
          float leaf = sgLeaf(rot * pt.xz, k, rib);
          vec3 leafC = mix(vec3(0.42, 0.62, 0.33), vec3(0.64, 0.79, 0.42), noise(rot * pt.xz * 18.0)) + rib * 0.15;
          if (topIn > 0.5) {
            float F = 0.04 + 0.6 * pow(1.0 - abs(dot(rd, wn)), 5.0);
            acc += T * (sgEnv(reflect(rd, wn)) * F * (1.0 - leaf) + leafC * leaf * (0.75 + 0.35 * wn.y));
            acc += T * pow(max(dot(reflect(rd, wn), normalize(vec3(0.3, 1.0, 0.2))), 0.0), 60.0) * 0.8 * (1.0 - leaf);
            T *= (1.0 - F) * (1.0 - leaf);
          } else {
            acc += T * leafC * leaf * 0.45;                         // a leaf seen from underneath
            T *= 1.0 - leaf * 0.85;
          }
        }
        float th = tw.y - tw.x;
        vec3 absorb = exp(-th * vec3(2.2, 0.9, 0.45));
        acc += T * (1.0 - absorb) * vec3(0.18, 0.55, 0.85) * 0.9;
        acc += T * vec3(0.6, 0.95, 1.0) * smoothstep(0.92, 1.0, length(pw.xz) / 0.955) * 0.25 * wOut;  // meniscus glow
        T *= absorb;
      }
    }
  }
  // the burst seen through the glass, bent a little by the sphere
  vec3 bd = tFirst < 1e8 ? normalize(rd - normalize(nFirst) * 0.22) : rd;
  vec3 col = acc + T * sgBurst(bd);

  // small glass bubbles on an orbit at radius 2.0
  for (int b = 0; b < 4; b++) {
    float fb = float(b);
    float a = t * (0.35 + 0.08 * fb) + fb * 1.571;
    vec3 c = vec3(cos(a) * 2.0, sin(t * 0.5 + fb * 2.0) * 0.6, sin(a) * 2.0);
    c *= 2.0 / length(c);
    float r = 0.09 + 0.04 * hash(vec2(fb, 1.0));
    vec3 oc = ro - c;
    float bb = dot(oc, rd), h = bb * bb - dot(oc, oc) + r * r;
    if (h > 0.0) {
      float tb = -bb - sqrt(h);
      if (tb > 0.0 && tb < tFirst) {
        vec3 n = (ro + rd * tb - c) / r;
        float F = 0.1 + 0.9 * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
        vec3 bc = mix(sgBurst(normalize(rd - n * 0.3)) * vec3(0.8, 0.92, 1.0), sgEnv(reflect(rd, n)), F);
        bc += vec3(1.0) * pow(max(dot(reflect(rd, n), sgCam * normalize(vec3(-0.45, 0.6, -0.65))), 0.0), 40.0) * (1.0 + 2.0 * uHigh);
        col = bc;
      }
    }
  }

  col *= 1.0 - 0.18 * dot(q, q);
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(pow(col, vec3(0.95)), 1.0);
}
` };
