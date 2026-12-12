import type { Scene } from '../scene';
/** Inside the Computer: a slow flight through a glossy glass motherboard city, light pulses racing along its traces */
export const INSIDE_COMPUTER: Scene = { id: 'computer', name: 'Inside the Computer', glsl: `
const float PC_C = 3.0; // city block size
float pcBox(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
vec3 pcChip(vec2 cell, float sw) {
  float h1 = hash(cell), h2 = hash(cell + 17.31), h3 = hash(cell + 41.7);
  return vec3(0.45 + 0.6 * h2, (0.12 + 1.5 * h1 * h1) * sw, 0.45 + 0.6 * fract(h2 * 7.3 + h3));
}
/* chips and capacitors, one per block; info = (kind, hash, height fraction, height) */
float pcMap(vec3 p, out vec4 info) {
  vec2 cell = floor(p.xz / PC_C);
  vec2 q = p.xz - (cell + 0.5) * PC_C;
  vec2 wall = PC_C * 0.5 - abs(q);
  float bound = min(wall.x, wall.y) + 0.3; // every part keeps 0.3 clear of its block's edge
  info = vec4(-1.0);
  float h1 = hash(cell), h2 = hash(cell + 17.31), h3 = hash(cell + 41.7);
  if (cell.x == 0.0 || h3 < 0.1) return bound; // the avenue the camera flies along, and empty lots
  float sw = 0.9 + 0.25 * uBass;
  float d;
  if (h1 > 0.8) {
    float r = 0.35 + 0.3 * h2, hh = (1.4 + 2.4 * h3) * sw;
    vec2 dd = vec2(length(q) - r, abs(p.y - hh * 0.5) - hh * 0.5);
    d = min(max(dd.x, dd.y), 0.0) + length(max(dd, 0.0)) - 0.08;
    info = vec4(1.0, h2, p.y / hh, hh);
  } else {
    vec3 b = pcChip(cell, sw);
    d = pcBox(vec3(q.x, p.y - b.y, q.y), b, 0.08);
    info = vec4(0.0, h2, p.y / (2.0 * b.y), 2.0 * b.y);
  }
  return min(d, bound);
}
vec3 pcNormal(vec3 p) {
  vec2 e = vec2(0.004, -0.004);
  vec4 i;
  return normalize(e.xyy * pcMap(p + e.xyy, i) + e.yyx * pcMap(p + e.yyx, i) + e.yxy * pcMap(p + e.yxy, i) + e.xxx * pcMap(p + e.xxx, i));
}
float pcMarch(vec3 ro, vec3 rd, int steps, float far, out vec4 info) {
  float tF = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  float t = 0.05;
  for (int i = 0; i < 90; i++) {
    if (i >= steps) break;
    float d = pcMap(ro + rd * t, info);
    if (d < 0.002 * t) return t;
    t += d;
    if (t > far || t > tF) break;
  }
  info = vec4(-1.0);
  return tF;
}
/* the room: deep blue above, bright aqua haze where the board meets the distance */
vec3 pcEnv(vec3 rd) {
  float y = rd.y;
  vec3 col = mix(vec3(0.35, 0.85, 0.95), vec3(0.03, 0.32, 0.68), smoothstep(-0.02, 0.16, y));
  col = mix(col, vec3(0.02, 0.08, 0.22), smoothstep(0.15, 0.6, y));
  col += vec3(0.7, 1.0, 1.0) * pow(max(1.0 - abs(y) * 5.0, 0.0), 3.0) * (0.3 + 0.25 * uBass);
  // soft light ribbon arcing over the board
  float rib = y - 0.22 - 0.07 * sin(rd.x * 2.5 + uTime * 0.2);
  col += vec3(0.3, 0.9, 0.8) * exp(-rib * rib * 300.0) * (0.25 + 0.4 * uBass) * smoothstep(0.0, 0.2, y);
  return col;
}
const vec3 PC_L = vec3(-0.35, 0.8, 0.48);
vec3 pcObj(vec3 p, vec3 rd, vec3 n, vec4 info) {
  float ndv = max(dot(n, -rd), 0.0);
  float fres = pow(1.0 - ndv, 3.0);
  vec3 r = reflect(rd, n);
  vec3 env = pcEnv(r);
  vec3 L = normalize(PC_L);
  float spec = pow(max(dot(r, L), 0.0), 70.0);
  vec3 col;
  if (info.x > 0.5) { // glossy capacitor tower with a glowing ring
    vec3 tint = mix(vec3(0.85, 0.95, 1.0), vec3(0.1, 0.75, 0.6), step(0.55, info.y));
    col = tint * (0.08 + 0.55 * max(dot(n, L), 0.0)) + env * (0.2 + 0.7 * fres) + spec * 3.0;
    float ring = smoothstep(0.03, 0.0, abs(info.z - 0.78) - 0.04);
    col += vec3(0.45, 1.0, 0.9) * ring * (0.5 + 1.5 * uPulse + 0.6 * uBass);
    col = mix(col, vec3(1.0), 0.25 * smoothstep(0.9, 1.0, info.z)); // white cap
  } else { // translucent glass chip, lit from inside
    vec3 tint = mix(vec3(0.0, 0.5, 0.9), vec3(0.2, 0.9, 0.45), smoothstep(0.45, 0.85, info.y));
    float glow = 0.3 + 0.8 * uBass + 0.5 * uPulse;
    col = tint * (0.05 + 0.6 * glow * pow(1.0 - info.z, 2.0)) + env * (0.08 + 0.85 * fres) + spec * 2.5;
    vec2 cell = floor(p.xz / PC_C);
    vec2 lq = p.xz - (cell + 0.5) * PC_C;
    vec3 b = pcChip(cell, 0.9 + 0.25 * uBass);
    vec3 e = b - abs(vec3(lq.x, p.y - b.y, lq.y)); // distance to each pair of faces
    float e2 = max(min(e.x, e.y), max(min(e.x, e.z), min(e.y, e.z))); // second smallest: near an edge
    col += mix(tint, vec3(1.0), 0.6) * smoothstep(0.1, 0.0, e2) * (0.35 + 0.4 * glow); // bright glass bevels
    if (n.y > 0.9) { // the die under the glass top
      vec2 g = abs(fract(lq * 3.0) - 0.5);
      float die = smoothstep(0.42, 0.38, max(abs(lq.x), abs(lq.y)) - 0.0) * smoothstep(0.5, 0.3, max(g.x, g.y));
      col += mix(tint, vec3(1.0), 0.5) * die * 0.35 * glow;
    } else {
      col += vec3(0.6, 0.85, 1.0) * 0.1 * smoothstep(0.55, 0.6, info.z); // Aero gloss band on the upper half
    }
  }
  return col;
}
/* the board: dark teal solder mask, copper-free glass traces carrying light */
vec3 pcBoard(vec3 p, float dist) {
  vec3 col = vec3(0.0, 0.07, 0.09) + vec3(0.0, 0.03, 0.03) * noise(p.xz * 3.0);
  vec2 g = p.xz / 0.375;
  vec2 gi = floor(g), gf = fract(g) - 0.5;
  float onZ = step(0.55, hash(vec2(gi.x, floor(p.z / 1.5))));
  float onX = step(0.72, hash(vec2(floor(p.x / 1.5), gi.y) + 5.1));
  float fade = exp(-dist * 0.05);
  float lz = onZ * smoothstep(0.1, 0.05, abs(gf.x));
  float lx = onX * smoothstep(0.1, 0.05, abs(gf.y));
  float via = onZ * onX * smoothstep(0.22, 0.17, length(gf)) * smoothstep(0.08, 0.12, length(gf));
  col += vec3(0.05, 0.32, 0.33) * max(max(lz, lx), via) * mix(0.35, 1.0, fade);
  float e = 0.35 + 1.4 * uPulse + 0.5 * uBass;
  float sz = fract(p.z * 0.035 + hash(vec2(gi.x, 3.7)) - uTime * 0.25);
  float sx = fract(p.x * 0.05 + hash(vec2(gi.y, 8.1)) + uTime * 0.2);
  float wz = onZ * smoothstep(0.2, 0.0, abs(gf.x));
  float wx = onX * smoothstep(0.2, 0.0, abs(gf.y));
  col += vec3(0.3, 0.95, 1.0) * wz * (pow(sz, 8.0) + 3.0 * pow(sz, 120.0)) * e;
  col += vec3(0.4, 1.0, 0.55) * wx * (pow(sx, 8.0) + 3.0 * pow(sx, 120.0)) * e * 0.8;
  vec4 info;
  float dc = pcMap(vec3(p.x, 0.04, p.z), info);
  col *= 0.4 + 0.6 * smoothstep(0.0, 0.25, dc); // contact shadow
  if (info.x > -0.5) col += vec3(0.1, 0.7, 0.8) * exp(-dc * 5.0) * (0.12 + 0.35 * uBass + 0.2 * uPulse); // chips light the board
  return col;
}
void main() {
  vec2 q = uv();
  float t = uTime;
  vec3 ro = vec3(1.5 + sin(t * 0.11) * 0.5, 2.3 + sin(t * 0.17) * 0.4, t * 1.6);
  vec3 ta = ro + vec3(sin(t * 0.07) * 1.8, -1.0, 6.0);
  vec3 rd = lookAt(ro, ta) * normalize(vec3(q, 1.35));
  vec4 info;
  float tH = pcMarch(ro, rd, 84, 60.0, info);
  vec3 col;
  if (tH > 1e8) col = pcEnv(rd);
  else {
    vec3 p = ro + rd * tH;
    if (info.x > -0.5) col = pcObj(p, rd, pcNormal(p), info);
    else {
      col = pcBoard(p, tH);
      // mirror-gloss board: one cheap reflection bounce
      vec3 r = reflect(rd, vec3(0.0, 1.0, 0.0));
      vec4 ri;
      float tr = pcMarch(p + r * 0.01, r, 34, 25.0, ri);
      vec3 rc = pcEnv(r);
      if (ri.x > -0.5 && tr < 25.0) { vec3 rp = p + r * tr; rc = mix(pcObj(rp, r, pcNormal(rp), ri), rc, smoothstep(5.0, 25.0, tr)); }
      float fres = 0.3 + 0.6 * pow(1.0 - max(-rd.y, 0.0), 4.0);
      col += rc * fres * 0.6;
    }
    col = mix(col, pcEnv(rd), 1.0 - exp(-tH * 0.018));
  }
  col += vec3(0.5, 0.9, 1.0) * 0.06 * uPulse * (1.0 - length(q)); // soft beat bloom
  col = 1.0 - exp(-col * 1.25);
  gl_FragColor = vec4(col, 1.0);
}
` };
