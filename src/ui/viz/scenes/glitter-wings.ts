import type { Scene } from '../scene';

/** Glitter Wings: iridescent butterflies stream toward the camera over a glossy pastel grid; the view eases from a skim to looking straight up */
export const GLITTER_WINGS: Scene = { id: 'glitterwings', name: 'Glitter Wings', glsl: `
const float GW_L = 20.0; // length of the flight lane, in z
/* pastel sky: pink horizon, lilac, cyan zenith, a steady iridescent halo ring ahead */
vec3 gwSky(vec3 rd) {
  float y = max(rd.y, 0.0);
  vec3 col = mix(vec3(1.0, 0.74, 0.88), vec3(0.76, 0.66, 1.0), smoothstep(0.0, 0.25, y));
  col = mix(col, vec3(0.36, 0.72, 1.0), smoothstep(0.2, 0.9, y));
  float k = dot(rd, vec3(0.0, 0.5145, 0.8575)); // the halo centre, 31 degrees up ahead
  float ring = smoothstep(0.06, 0.0, abs(k - 0.9));
  col += (0.55 + 0.45 * cos(6.2832 * ((k - 0.9) * 8.0 + vec3(0.0, 0.33, 0.67)))) * ring * 0.35;
  return col;
}
/* glossy lilac floor with a pink / cyan grid scrolling toward the camera; reflects the sky */
vec3 gwFloor(vec3 p, vec3 rd, float foot) {
  vec2 g = vec2(p.x, p.z + uTime * 1.5) * 0.7;
  vec2 f = abs(fract(g) - 0.5);
  float w = 0.04;
  float lx = smoothstep(w + foot, w, 0.5 - f.x), lz = smoothstep(w + foot, w, 0.5 - f.y);
  float fade = 1.0 - smoothstep(0.1, 0.45, foot); // grid lines melt into the haze before they alias
  vec3 col = mix(vec3(0.64, 0.56, 0.9), gwSky(vec3(rd.x, -rd.y, rd.z)), 0.25 + 0.55 * pow(1.0 - max(-rd.y, 0.0), 4.0));
  col = mix(col, vec3(0.5, 0.95, 1.0), lx * fade * 0.8);
  col = mix(col, vec3(1.0, 0.5, 0.85), lz * fade * 0.8);
  return col;
}
/* one wing in its own plane: x out along the span (>= 0), y forward along the body; signed distance */
float gwWing(vec2 p) {
  const vec2 R = vec2(0.8776, 0.4794); // 0.5 rad
  vec2 a = p - vec2(0.55, 0.26);
  a = vec2(R.x * a.x + R.y * a.y, -R.y * a.x + R.x * a.y) / vec2(0.62, 0.36);
  vec2 b = p - vec2(0.42, -0.3);
  b = vec2(R.x * b.x - R.y * b.y, R.y * b.x + R.x * b.y) / vec2(0.42, 0.3);
  return max(min((length(a) - 1.0) * 0.36, (length(b) - 1.0) * 0.3), -p.x);
}
/* ray vs one wing (hinge at c along h, spanning along w): hit distance or 1e9, wing coords in uvw */
float gwPlane(vec3 ro, vec3 rd, vec3 c, vec3 h, vec3 w, float sc, inout vec3 uvw) {
  vec3 n = cross(w, h);
  float dn = dot(rd, n);
  if (abs(dn) < 1e-4) return 1e9;
  float t = dot(c - ro, n) / dn;
  if (t < 0.05) return 1e9;
  vec3 x = ro + rd * t - c;
  vec2 p = vec2(dot(x, w), dot(x, h)) / sc;
  float d = gwWing(p);
  if (d > 0.0) return 1e9;
  uvw = vec3(p, d);
  return t;
}
void main() {
  vec2 q = uv();
  float t = uTime;
  // framing, 80 s cycle: a low skim toward the halo, easing to lying on the floor looking up at the stream
  float up = smoothstep(-0.45, 0.45, sin(t * 6.2832 / 80.0 - 0.8));
  vec3 ro = vec3(0.4 * sin(t * 0.05), mix(1.0, 0.4, up), 0.0);
  float pitch = mix(0.06, 0.8, up);
  vec3 ta = ro + vec3(0.25 * sin(t * 0.07), sin(pitch), cos(pitch));
  float lens = mix(1.25, 0.95, up); // wider looking up: the butterflies stream overhead
  vec3 rd = normalize(lookAt(ro, ta) * vec3(q, lens));
  float sw = 0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0)); // a smooth swell, half a beat wide

  vec3 col;
  float tf = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  if (tf < 1e8) {
    float foot = tf / (uRes.y * lens * max(-rd.y, 0.03)) * 2.0;
    col = gwFloor(ro + rd * tf, rd, foot);
    col = mix(col, gwSky(vec3(rd.x, 0.0, rd.z)), smoothstep(10.0, 45.0, tf)); // haze to the horizon
  } else {
    col = gwSky(rd);
  }

  // butterflies: a bounding sphere each, then the two flapping wing planes
  float best = 1e9;
  vec3 hit = vec3(0.0);
  float hid = 0.0, hz = 0.0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float h1 = fract(fi * 0.618 + 0.13), h2 = fract(fi * 0.381 + 0.71);
    float z = mod(GW_L * h2 - t * (1.6 + 0.4 * h1), GW_L) - 2.0; // toward the camera at a fixed speed, then round again
    float side = mod(fi, 2.0) * 2.0 - 1.0;
    vec3 c = vec3(side * (1.6 + 2.6 * h1) + 0.4 * sin(t * 0.9 + fi), 2.1 + 1.8 * h2 + 0.35 * sin(t * 1.4 + fi * 2.0), z);
    float sc = (1.0 + 0.4 * h2) * (1.0 + 0.03 * sw);
    vec3 oc = ro - c;
    float b = dot(oc, rd);
    if (b * b - dot(oc, oc) + 1.21 * sc * sc < 0.0 || b > 0.0) continue; // missed the bounding sphere (or behind)
    float fl = (0.75 + 0.15 * uBass) * sin(t * 7.0 + fi * 1.7) + 0.2; // flap at a fixed rate
    float cf = cos(fl), sf = sin(fl);
    vec3 hd = normalize(vec3(0.15 * side, 0.08, -1.0));
    vec3 xa = normalize(cross(vec3(0.0, 1.0, 0.0), hd)), ya = cross(hd, xa);
    vec3 uvw;
    float tw = gwPlane(ro, rd, c, hd, cf * xa + sf * ya, sc, uvw);
    if (tw < best) { best = tw; hit = uvw; hid = fi; hz = z; }
    tw = gwPlane(ro, rd, c, hd, -cf * xa + sf * ya, sc, uvw);
    if (tw < best) { best = tw; hit = uvw; hid = fi; hz = z; }
  }
  if (best < 1e8) {
    vec2 p = hit.xy;
    float d = -hit.z;
    // iridescent wing: hue across the span and with the view, white glossy rim, pale spots, glitter
    float hh = p.x * 0.7 + p.y * 0.4 + hid * 0.21 + uHue * 0.3 + 0.1 * uMid;
    vec3 wc = 0.62 + 0.38 * cos(6.2832 * (hh + vec3(0.0, 0.33, 0.67)));
    wc = mix(wc, vec3(1.0, 0.45, 0.8), 0.25);
    wc *= 0.75 + 0.25 * smoothstep(0.0, 0.25, d); // a darker glossy edge band
    wc = mix(wc, vec3(1.0), smoothstep(0.03, 0.0, abs(d - 0.05)) * 0.7); // white rim line
    float spot = smoothstep(0.09, 0.06, length(p - vec2(0.68, 0.3))) + smoothstep(0.07, 0.045, length(p - vec2(0.45, -0.34)));
    wc = mix(wc, vec3(1.0, 0.97, 1.0), spot * 0.75);
    wc = mix(wc, vec3(0.32, 0.2, 0.55), smoothstep(0.07, 0.04, p.x) * step(abs(p.y), 0.5)); // the body
    vec2 gc = floor(p * 40.0);
    float gh = hash(gc + hid * 7.0);
    wc += vec3(1.0) * step(0.88, gh) * (0.5 + 0.5 * sin(t * 4.0 + gh * 300.0)) * 0.3 * smoothstep(14.0, 4.0, best);
    float edge = smoothstep(0.0, 1.5 * best / (uRes.y * lens), d); // soft silhouette
    float far = smoothstep(GW_L - 4.0, GW_L - 9.0, hz); // fade in at the far end of the lane
    col = mix(col, wc, edge * far);
  }

  // sparkle stars drifting down the screen, more with the highs
  vec2 sg = q * 7.0 + vec2(0.0, t * 0.15);
  vec2 sid = floor(sg), sf2 = fract(sg) - 0.5;
  float sh = hash(sid + 4.0);
  if (sh < 0.1 + 0.1 * uHigh) {
    vec2 sd = abs(sf2 - (vec2(hash(sid + 3.1), hash(sid + 7.7)) - 0.5) * 0.5);
    float s = exp(-length(sd) * 30.0) + exp(-sd.x * 70.0 - sd.y * 9.0) + exp(-sd.y * 70.0 - sd.x * 9.0);
    col += vec3(1.0, 0.96, 1.0) * clamp(s, 0.0, 1.0) * (0.5 + 0.5 * sin(t * (1.5 + 2.0 * sh) + sh * 60.0)) * 0.6;
  }
  col *= 1.0 + 0.03 * sw;
  col *= 1.0 - 0.2 * dot(q, q); // vignette
  float m = max(max(col.r, col.g), col.b);
  if (m > 0.85) col *= (0.85 + 0.15 * (1.0 - exp((0.85 - m) * 6.0))) / m; // roll off highlights, keep the hue
  gl_FragColor = vec4(col, 1.0);
}
` };
