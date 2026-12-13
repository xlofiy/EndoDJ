import type { Scene } from '../scene';

/** Archipelago: a slow aerial flyover of green fractal islands ringed by white sand and turquoise shallows over a deep blue sea, cumulus shadows drifting across */
export const ARCHIPELAGO: Scene = { id: 'archipelago', name: 'Archipelago', glsl: `
const float AR_TOP = 9.0; // highest island peak: the march starts where the ray crosses this height
vec3 arSun() { return normalize(vec3(-0.45, 0.62, 0.55)); }
float arFbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
/* height above sea level: islands where the low-frequency field crests, ridged peaks on the bigger ones */
float arHeight(vec2 p) {
  float f = arFbm3(p * 0.03) - 0.56;
  float h = f * 60.0 + (noise(p * 0.11) - 0.5) * 2.2;
  return h > 0.0 ? AR_TOP * (1.0 - exp(-h * 0.07)) : h; // soft summits, no plateaus
}
vec3 arNormal(vec2 p) {
  float e = 0.35, h = arHeight(p);
  return normalize(vec3(h - arHeight(p + vec2(e, 0.0)), e, h - arHeight(p + vec2(0.0, e))));
}
/* cumulus field on a high plane; cover 0..1 */
float arCloud(vec2 p) { return smoothstep(0.5, 0.78, arFbm3(p * 0.006 + vec2(uTime * 0.006, 0.0))); }
const float AR_CLOUD_Y = 15.0; // a low cumulus deck between the camera and the sea: parallax, and the shadows it casts
float arPuff(vec2 p) { return smoothstep(0.58, 0.68, arFbm3(p * 0.045 + vec2(uTime * 0.03, 4.0))); }
float arShadow(vec3 p) { return arPuff(p.xz + arSun().xz / arSun().y * (AR_CLOUD_Y - p.y)); }
vec3 arSkyBase(vec3 rd) {
  vec3 col = mix(vec3(0.80, 0.93, 1.0), vec3(0.10, 0.42, 0.88), pow(max(rd.y, 0.0), 0.5));
  float s = max(dot(rd, arSun()), 0.0);
  return col + vec3(1.0, 0.93, 0.78) * (pow(s, 500.0) * 4.0 + pow(s, 10.0) * 0.25);
}
vec3 arSky(vec3 ro, vec3 rd) {
  vec3 col = arSkyBase(rd);
  if (rd.y > 0.02) {
    vec2 p = ro.xz + rd.xz * ((90.0 - ro.y) / rd.y);
    float c = arCloud(p);
    float lit = arCloud(p + arSun().xz * 6.0);
    vec3 cl = mix(vec3(0.66, 0.76, 0.88), vec3(1.0), clamp(1.0 - (lit - c) * 2.5, 0.0, 1.0));
    col = mix(col, cl, c * smoothstep(0.02, 0.2, rd.y) * 0.9);
  }
  return col;
}
vec3 arLand(vec3 p, vec3 rd) {
  vec3 n = arNormal(p.xz);
  float h = p.y;
  float tex = noise(p.xz * 0.9);
  vec3 grass = mix(vec3(0.30, 0.62, 0.20), vec3(0.52, 0.76, 0.28), tex);
  vec3 forest = mix(vec3(0.08, 0.34, 0.14), vec3(0.14, 0.44, 0.17), noise(p.xz * 2.3));
  vec3 col = mix(grass, forest, smoothstep(0.4, 0.75, noise(p.xz * 0.4 + 3.0)) * smoothstep(0.6, 1.4, h) * 0.75);
  col = mix(col, vec3(0.55, 0.52, 0.46), smoothstep(0.75, 0.55, n.y) * 0.8); // bare cliffs
  col = mix(vec3(0.96, 0.92, 0.80), col, smoothstep(0.25, 0.65, h + tex * 0.2)); // white sand rim
  float dif = max(dot(n, arSun()), 0.0);
  float sh = 1.0 - 0.45 * arShadow(p);
  return col * (0.32 + 0.9 * dif * sh) + vec3(0.05, 0.08, 0.12);
}
void main() {
  vec2 q = uv();
  float t = uTime * 0.5;
  // perspective cycle (~84 s): a god's-eye map view straight down slowly tilts up to an oblique view with the horizon, and back
  float k = smoothstep(0.15, 0.85, 0.5 - 0.5 * cos(uTime * 0.075));
  vec3 ro = vec3(sin(t * 0.07) * 40.0, mix(80.0, 32.0, k) + sin(t * 0.11) * 3.0 + uBass * 0.8, t * 5.0);
  vec3 fwd = normalize(vec3(cos(t * 0.07) * 0.2 + sin(t * 0.05) * 0.25, mix(-3.2, -0.27 + 0.04 * sin(t * 0.09), k), 1.0));
  ro.y = max(ro.y, max(arHeight(ro.xz), arHeight(ro.xz + fwd.xz * 20.0)) + 18.0); // never into a peak
  // slow roll: banking into the S-curve, strongest in the map view
  float roll = 0.12 * sin(t * 0.07 + 1.0) * (1.4 - k);
  vec3 f = normalize(fwd), r0 = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u0 = cross(f, r0);
  vec3 rr = r0 * cos(roll) + u0 * sin(roll);
  mat3 cam = mat3(rr, cross(f, rr), f);
  vec3 rd = cam * normalize(vec3(q, mix(1.25, 1.7, k))); // wider lens looking down, longer at the horizon
  vec3 col = arSky(ro, rd);
  if (rd.y < 0.0) {
    // march only between the peak plane and the sea: everything below the sea is the water plane
    float t0 = (AR_TOP - ro.y) / rd.y, t1 = -ro.y / rd.y;
    float d = max(t0, 0.0), hit = -1.0;
    for (int i = 0; i < 32; i++) {
      vec3 p = ro + rd * d;
      float dh = p.y - arHeight(p.xz);
      if (dh < 0.01 * d) { hit = d; break; }
      d += max(dh * 0.65, 0.008 * d + 0.05);
      if (d > min(t1, 320.0)) break; // haze hides the far field
    }
    float tHit = hit > 0.0 ? hit : t1;
    vec3 p = ro + rd * tHit;
    if (hit > 0.0 && p.y > 0.0) {
      col = arLand(p, rd);
    } else {
      // water: colour by the seabed depth below, then a sky reflection with fresnel
      p = ro + rd * t1;
      float depth = max(-arHeight(p.xz), 0.0);
      vec3 wcol = mix(vec3(0.42, 0.93, 0.86), vec3(0.08, 0.62, 0.78), smoothstep(0.3, 4.0, depth));
      wcol = mix(wcol, vec3(0.02, 0.22, 0.55), smoothstep(4.0, 10.0, depth));
      wcol += vec3(0.25, 0.25, 0.2) * smoothstep(1.2, 0.0, depth) * noise(p.xz * 1.3 + uTime * 0.2); // sandy floor
      float sh = 1.0 - 0.4 * arShadow(p);
      wcol *= sh;
      vec2 w = p.xz * 0.35 + vec2(uTime * 0.25, uTime * 0.18);
      vec3 n = normalize(vec3((noise(w) - 0.5) * 0.12, 1.0, (noise(w + 5.1) - 0.5) * 0.12));
      vec3 r = reflect(rd, n);
      float fres = 0.04 + 0.6 * pow(1.0 - max(-rd.y, 0.0), 5.0);
      col = mix(wcol, arSkyBase(r), fres); // cloudless reflection: the clouds are too far out to read in it
      col += vec3(1.0, 0.95, 0.85) * pow(max(dot(r, arSun()), 0.0), 40.0) * 0.25 * sh;
      col = mix(col, vec3(1.0), smoothstep(0.35, 0.0, depth) * 0.55 * (0.6 + 0.4 * noise(p.xz * 2.0 + uTime * 0.4))); // surf line
    }
    col = mix(col, vec3(0.78, 0.9, 1.0), 1.0 - exp(-max(tHit - 50.0, 0.0) * 0.006)); // aerial haze
    if (ro.y > AR_CLOUD_Y) {
      float tc = (AR_CLOUD_Y - ro.y) / rd.y;
      vec2 cp = ro.xz + rd.xz * tc;
      float c = arPuff(cp);
      if (c > 0.0) {
        float lit = arPuff(cp + arSun().xz * 1.5);
        vec3 cl = mix(vec3(0.64, 0.73, 0.86), vec3(1.0, 0.99, 0.96), clamp(1.0 - (lit - c) * 1.4, 0.0, 1.0) * (0.75 + 0.25 * noise(cp * 0.4)));
        cl = mix(cl, vec3(0.8, 0.9, 1.0), 1.0 - exp(-max(tc - 50.0, 0.0) * 0.006));
        col = mix(col, cl, c * 0.95);
      }
    }
  }
  col *= 1.0 + 0.03 * uPulse;
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.5), vec3(0.92)), 1.0);
}
` };
