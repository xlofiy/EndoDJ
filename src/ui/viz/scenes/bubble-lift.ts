import type { Scene } from '../scene';

/**
 * Bubble Lift: riding a glass bubble up a spiral rail around a tall chrome-and-glass spire, rising
 * through deck after deck of sunlit cloud. Other bubbles ride the rail above and below. The view cycles:
 * looking up the spire into the light, out across the cloud decks sliding by, and straight down the drop.
 */
export const BUBBLE_LIFT: Scene = { id: 'bubblelift', name: 'Bubble Lift', glsl: `
const float BL_GAP = 60.0;   // cloud decks every 60 units
const float BL_RAIL = 8.0;   // the rail's radius around the spire
const float BL_SPIRE = 1.8;
const float BL_TWIST = 0.05; // rail angle per unit of height
float blY; // the camera's height, wrapped into one deck period (the world repeats upwards)
vec3 blRail(float y) { float a = y * BL_TWIST; return vec3(cos(a) * BL_RAIL, y, sin(a) * BL_RAIL); }
float blFbm3(vec2 p) { return 0.5 * noise(p) + 0.25 * noise(p * 2.03 + 1.7) + 0.125 * noise(p * 4.1 + 5.2); }
/* a cloud deck (index k: its own pattern): rgb, alpha, seen from below (up) or above */
vec4 blDeck(vec3 p, float k, bool fromBelow) {
  vec2 w = p.xz * 0.018 + vec2(k * 7.31, k * 3.17) + vec2(uTime * 0.01, 0.0);
  float d = blFbm3(w);
  float hole = smoothstep(0.0, 30.0, length(p.xz) - 10.0); // a clear shaft around the spire
  float a = smoothstep(0.47, 0.68, d) * hole;
  float lit = smoothstep(0.42, 0.75, blFbm3(w + sunDir().xz * 0.04));
  vec3 top = mix(vec3(0.78, 0.84, 0.94), vec3(1.0, 0.98, 0.94), clamp(1.0 - (lit - d) * 4.0, 0.0, 1.0));
  vec3 under = mix(vec3(0.55, 0.65, 0.82), vec3(0.85, 0.9, 0.98), smoothstep(0.66, 0.45, d)); // thin edges glow
  return vec4(fromBelow ? under : top, a * 0.95);
}
/* the spire: chrome bands and blue glass panels, reflecting the sky */
vec3 blSpire(vec3 p, vec3 rd, vec2 c) {
  vec3 n = normalize(vec3(p.x - c.x, 0.0, p.z - c.y));
  vec3 r = reflect(rd, n);
  float band = smoothstep(0.92, 0.97, abs(fract(p.y / 15.0) - 0.5) * 2.0);  // chrome rings every 15 units
  float rib = smoothstep(0.85, 0.95, abs(fract(atan(n.z, n.x) * 1.9099) - 0.5) * 2.0); // 12 vertical ribs
  float fres = 0.2 + 0.8 * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
  vec3 env = r.y > 0.0 ? aeroSky(r) : mix(vec3(0.75, 0.82, 0.92), vec3(0.4, 0.55, 0.7), -r.y);
  vec3 glass = mix(vec3(0.05, 0.3, 0.55), env, fres);
  vec3 chrome = env * 1.05;
  vec3 col = mix(glass, chrome, max(band, rib * 0.8));
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(r, sunDir()), 0.0), 60.0) * 1.2;
  col *= 0.8 + 0.25 * max(dot(n, sunDir()), 0.0);
  return col;
}
/* iridescent thin film of a bubble */
vec3 blFilm(float e) { return 0.55 + 0.45 * cos(6.2832 * (e * 1.3 + vec3(0.0, 0.33, 0.67) + uHue)); }
void main() {
  vec2 q = uv();
  float sw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0));
  blY = mod(uTime * 3.2, BL_GAP);
  // view (yaw from the spire, pitch, focal), eased one into the next (~150 s cycle)
  float ph = mod(uTime / 50.0, 3.0);
  float kk = smoothstep(0.65, 1.0, fract(ph));
  int seg = int(ph);
  vec3 F0 = vec3(0.45, 1.05, 0.75), F1 = vec3(1.75, 0.2, 1.05), F2 = vec3(0.85, -1.1, 0.85);
  vec3 A = seg == 0 ? F0 : (seg == 1 ? F1 : F2);
  vec3 B = seg == 0 ? F1 : (seg == 1 ? F2 : F0);
  vec3 F = mix(A, B, kk);
  vec3 ro = blRail(blY);
  vec2 inw = -normalize(ro.xz), tan2 = vec2(-inw.y, inw.x);
  vec2 h = inw * cos(F.x) + tan2 * sin(F.x);
  vec3 dir = vec3(h.x * cos(F.y), sin(F.y), h.y * cos(F.y));
  mat3 cam = lookAt(ro, ro + dir);
  vec3 rd = cam * normalize(vec3(q, F.z));
  // solid hits: the spire, and the other bubbles on the rail
  float tHit = 1e9;
  vec3 col = vec3(0.0);
  // ours at the centre, and five more far out across the clouds
  float A2 = dot(rd.xz, rd.xz);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 c = i == 0 ? vec2(0.0) : vec2(cos(fi * 2.4 + 0.6), sin(fi * 2.4 + 0.6)) * (40.0 + fi * 32.0);
    float rad = i == 0 ? BL_SPIRE : 2.5 + fi * 0.5;
    vec2 o = ro.xz - c;
    float B2 = dot(o, rd.xz), hs = B2 * B2 - A2 * (dot(o, o) - rad * rad);
    if (hs > 0.0) {
      float t = (-B2 - sqrt(hs)) / A2;
      if (t > 0.0 && t < tHit) { tHit = t; col = blSpire(ro + rd * t, rd, c); }
    }
  }
  for (int i = 0; i < 6; i++) {
    float off = (float(i) - 2.5) * 22.0; // spaced along the rail, above and below
    vec3 c = blRail(blY + off);
    float br = 1.9 + uBass * 0.12;
    vec3 oc = ro - c;
    float b = dot(oc, rd), hh = b * b - dot(oc, oc) + br * br;
    if (hh > 0.0 && -b - sqrt(hh) > 0.0 && -b - sqrt(hh) < tHit) {
      tHit = -b - sqrt(hh);
      vec3 n = (ro + rd * tHit - c) / br;
      vec3 r = reflect(rd, n);
      float e = max(dot(-rd, n), 0.0);
      vec3 behind = r.y > 0.0 ? aeroSky(r) : vec3(0.8, 0.86, 0.95);
      col = mix(aeroSky(rd) * 0.95, behind, 0.25 + 0.6 * pow(1.0 - e, 2.0));
      col = mix(col, blFilm(e), pow(1.0 - e, 1.5) * 0.45);
      col += vec3(1.0) * smoothstep(0.75, 0.95, dot(n, normalize(vec3(-0.3, 0.8, 0.0) - rd * 0.4))) * 0.5; // window gloss
      col += vec3(1.0, 0.85, 0.6) * smoothstep(-0.2, -0.9, n.y) * 0.25; // the seat light inside
    }
  }
  if (tHit > 1e8) {
    col = aeroSky(rd);
    if (rd.y < 0.0) col = mix(vec3(0.62, 0.78, 0.9), vec3(0.3, 0.55, 0.45), smoothstep(-0.2, -0.9, rd.y)); // the far land below
  }
  // the cloud decks between the eye and the hit, nearest first (up to 3 in the ray's direction)
  if (abs(rd.y) > 0.002) {
    float sy = sign(rd.y);
    // the first deck the ray meets (decks at 30 + 60 n)
    float yk = blY < BL_GAP * 0.5 ? (sy > 0.0 ? BL_GAP * 0.5 : -BL_GAP * 0.5) : (sy > 0.0 ? BL_GAP * 1.5 : BL_GAP * 0.5);
    vec3 acc = vec3(0.0);
    float tr = 1.0;
    for (int i = 0; i < 3; i++) {
      float t = (yk - ro.y) / rd.y;
      if (t > tHit || tr < 0.03) break;
      vec4 dk = blDeck(ro + rd * t, floor(yk / BL_GAP + floor(uTime * 3.2 / BL_GAP)), sy > 0.0);
      float fog = 1.0 - exp(-t * 0.004);
      dk.rgb = mix(dk.rgb, vec3(0.8, 0.88, 0.97), fog);
      acc += tr * dk.a * dk.rgb;
      tr *= 1.0 - dk.a;
      yk += sy * BL_GAP;
    }
    col = acc + tr * col;
  }
  // inside our own bubble: a thin iridescent rim around the view and a soft reflection of the window
  float r2 = length(q * vec2(0.85, 1.0));
  float rim = smoothstep(0.62, 1.05, r2);
  col = mix(col, col * 0.85 + blFilm(r2) * 0.35, rim * 0.5);
  col += vec3(0.9, 0.95, 1.0) * smoothstep(0.08, 0.0, abs(length(q - vec2(-0.55, 0.35)) - 0.12)) * 0.08;
  col *= 1.0 + sw * 0.025;
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; }
  gl_FragColor = vec4(col, 1.0);
}
` };
