import type { Scene } from '../scene';

/**
 * Archipelago: a tropical atoll chain. Volcanic islands with radial gullies, cliffs and white beaches sit inside turquoise
 * lagoons ringed by a reef surf line that drops to deep blue; a deep channel winds through, and a white sailboat
 * runs down it leaving a wake. Cumulus drift overhead and cast shadows on the sea. The camera cycles three shots
 * (100 s): a low swoop down the channel toward a hero island, a crane up to a god's-eye spiral over the boat,
 * and a telephoto across the lagoon at the next island.
 */
export const ARCHIPELAGO: Scene = { id: 'archipelago', name: 'Archipelago', glsl: `
const float AR_TOP = 19.5;   // the hero's summit (arH tops out at 19.4): marches stop once a ray is above this
const float AR_MINOR = 8.2;  // the other islands stay below this (field at most 0.79: arH 8.1)
const float AR_NEAR = 140.0; // the other islands are marched this far; beyond, they are flat colour on the sea
const float AR_CLOUD = 42.0; // the cumulus deck: sky from below, a layer over the sea from the god's-eye height
const float AR_SPEED = 3.0;
const float AR_ISLE = 300.0; // one hero island per AR_ISLE along z = per camera cycle, so each cycle frames one
vec3 arSun() { return normalize(vec3(-0.72, 0.52, 0.45)); }
float sq(float x) { return x * x; }
float arLane(float z) { return 36.0 * sin(z * 0.009); }
float arLaneD(float z) { return 0.324 * cos(z * 0.009); }
/* the hero island nearest along z, beside the channel (x given from the lane at the point: it bends with it) */
vec2 arHero(float z) {
  float c = floor((z - 150.0) / AR_ISLE + 0.5);
  return vec2(mod(c, 2.0) > 0.5 ? 64.0 : -64.0, c * AR_ISLE + 150.0); // alternate sides
}
/* island field: > 0 land, 0 the shoreline, about -0.3 the reef crest, below that open sea. Two octaves (the
   third's mean stands in for it): fine detail comes from the shading, the march stays cheap */
/* x: the field without the boat's channel, y: with it carved deep (what the march and the land use) */
vec2 arField2(vec2 p, float lod) {
  vec2 q = p * 0.021;
  float f = 0.5 * noise(q) + 0.1875;
  if (lod < 1.0) f += (1.0 - lod) * 0.25 * (noise(q * 2.03 + vec2(1.7, 9.2)) - 0.5); // far off, in the haze, one octave is enough
  float lx = p.x - arLane(p.y);
  float e = max((f - 0.55) * 3.0, 1.25 - 1.3 * length(vec2(lx, p.y) - arHero(p.y)) / 50.0 + (f - 0.5) * 0.6);
  return vec2(e, e - 0.95 * (1.0 - smoothstep(4.0, 30.0, abs(lx) - 30.0 * (f - 0.4)))); // channel banks wander with the field
}
float arField(vec2 p, float lod) { return arField2(p, lod).y; }
/* the march's distance window [x, y] for the hero centred at c (a cylinder wide enough for the lane's shear) */
vec2 arSlab(vec3 ro, vec3 rd, vec2 c) {
  vec2 o = ro.xz - c;
  float a = max(dot(rd.xz, rd.xz), 1e-6), b = dot(o, rd.xz), k = dot(o, o) - 78.0 * 78.0, D = b * b - a * k;
  if (D < 0.0) return vec2(1e9, -1e9);
  D = sqrt(D);
  return vec2((-b - D) / a, (-b + D) / a);
}
float arH(float e, vec2 p) {
  if (e < 0.0) {
    float h = -0.35 - 1.5 * smoothstep(0.02, 0.2, -e);   // lagoon floor deepening off the beach
    h = mix(h, -0.12, smoothstep(0.2, 0.29, -e));        // up onto the reef crest
    return mix(h, -16.0, smoothstep(0.32, 0.42, -e));    // the drop-off
  }
  float h = min(e, 0.1) * 3.0; // beach
  if (e > 0.1) {
    float rn = 1.0 - abs(2.0 * noise(p * 0.085) - 1.0); // ridged: sharp crests, gullies between
    float x = min(e - 0.1, 1.6);
    h += smoothstep(0.1, 0.17, e) * (1.4 + 11.0 * x * sqrt(x) * (0.7 + 0.3 * rn)); // a low cliff behind the beach, then the peaks
  }
  return h;
}
/* an upper bound of arH for a field value below e (ridges at their highest) */
float arHUp(float e) { float x = clamp(e - 0.1, 0.0, 1.6); return e < 0.0 ? 0.0 : 0.3 + smoothstep(0.1, 0.17, e) * (1.4 + 11.0 * x * sqrt(x)); }
/* inverse of arHUp: the field value below which no land reaches height y */
float arEMax(float y) { float z = (y - 1.7) / 11.0; return y < 0.3 ? 0.0 : (y < 1.7 ? 0.1 : 0.1 + (z < 1.0 ? z : sqrt(z))); } // under the true z^(2/3): safe
float arHeight(vec2 p) { return arH(arField(p, 0.0), p); }
/* shading-only relief: finer ridges and gullies on the slopes, too small to change the silhouette */
float arDetail(vec2 p) {
  vec2 rel = vec2(p.x - arLane(p.y), p.y) - arHero(p.y);
  float r = length(rel);
  // on the hero, gullies running down from the summit (|angle|: no seam); elsewhere plain ridges
  float g = mix(noise(p * 0.31), noise(vec2(abs(atan(rel.y, rel.x)) * 14.0, r * 0.06)), smoothstep(80.0, 50.0, r) * smoothstep(8.0, 25.0, r)); // fan out from the top, not from a point
  return 1.0 - abs(2.0 * g - 1.0);
}
float arHD(vec2 p) {
  float h = arHeight(p);
  return h + arDetail(p) * 1.2 * smoothstep(0.4, 3.0, h);
}
vec3 arNormal(vec2 p) {
  float e = 0.3, h = arHD(p); // not the hit height: that is off by up to the march tolerance
  return normalize(vec3(h - arHD(p + vec2(e, 0.0)), e, h - arHD(p + vec2(0.0, e))));
}
/* cumulus cover 0..1 on the deck plane; hi adds the fine octaves for the one shading call */
float arPuff(vec2 p, bool hi) {
  vec2 w = p * 0.018 + vec2(uTime * 0.012, 3.0);
  return smoothstep(0.56, 0.74, hi ? fbm(w) : fbm3(w) + 0.047);
}
float arShadow(vec3 p) { return arPuff(p.xz + arSun().xz / arSun().y * (AR_CLOUD - p.y), false); }
/* a lit cumulus seen at deck point cp: rgb, alpha */
vec4 arCloudCol(vec2 cp, vec3 rd, bool below) {
  float c = arPuff(cp, false); // soft Aero cumulus: the fine octaves are not worth their cost
  if (c <= 0.0) return vec4(0.0);
  float lit = arPuff(cp + arSun().xz * 9.0, false);
  float sh = clamp(1.0 - (lit - c) * 1.8, 0.0, 1.0); // the side away from the sun is in the cloud's own shade
  vec3 base = below ? vec3(0.62, 0.71, 0.84) : vec3(0.7, 0.78, 0.9);
  vec3 col = mix(base, vec3(1.0, 0.99, 0.96), sh * (below ? 0.9 - 0.35 * c : 1.0));
  col += vec3(1.0, 0.9, 0.7) * pow(max(dot(rd, arSun()), 0.0), 10.0) * (1.0 - c) * 0.6; // silver lining
  return vec4(col, c);
}
vec3 arSkyBase(vec3 rd) {
  float y = max(rd.y, 0.0);
  vec3 col = mix(vec3(0.80, 0.93, 1.0), vec3(0.05, 0.36, 0.86), pow(y, 0.45));
  float s = max(dot(rd, arSun()), 0.0);
  return col + vec3(1.0, 0.93, 0.78) * (pow(s, 700.0) * 5.0 + pow(s, 12.0) * 0.3);
}
vec3 arSky(vec3 ro, vec3 rd) {
  vec3 col = arSkyBase(rd);
  if (rd.y > 0.01 && ro.y < AR_CLOUD) {
    float tc = (AR_CLOUD - ro.y) / (rd.y + 0.07); // bent up near the horizon: distant cumulus keep their puff
    vec4 cl = arCloudCol((ro.xz + rd.xz * tc) * 0.6, rd, true); // bigger cumulus overhead than the deck's shadows: reads better
    cl.rgb = mix(cl.rgb, vec3(0.82, 0.93, 1.0), 1.0 - exp(-tc * 0.0025));
    col = mix(col, cl.rgb, cl.a * smoothstep(0.01, 0.12, rd.y));
  }
  return col;
}
vec3 arLand(vec3 p, float tHit) {
  vec3 n = arNormal(p.xz);
  float h = p.y;
  float tex = fbm3(p.xz * 0.35) + 0.047;
  vec3 jungle = mix(vec3(0.07, 0.33, 0.12), vec3(0.30, 0.62, 0.18), smoothstep(0.35, 0.7, tex));
  jungle = mix(jungle, vec3(0.45, 0.72, 0.25), smoothstep(0.75, 1.0, n.y) * 0.4); // sunny grass on the flats
  vec3 rock = mix(vec3(0.36, 0.34, 0.30), vec3(0.58, 0.54, 0.46), 0.5 + 0.5 * sin(h * 2.6 + tex * 3.0)); // dark volcanic strata
  vec3 col = mix(jungle, rock, smoothstep(0.5, 0.3, n.y + tex * 0.2) * 0.85);
  // palms along the back of the beach: dark crowns with a glossy top, faded out before they alias
  vec2 g = p.xz * 0.9, id = floor(g);
  float pd = length(fract(g) - 0.5 - (vec2(hash(id), hash(id + 3.7)) - 0.5) * 0.5);
  float palm = smoothstep(0.3, 0.18, pd) * step(0.35, hash(id + 9.1)) * smoothstep(2.6, 0.5, h) * smoothstep(0.25, 0.5, h) * smoothstep(120.0, 40.0, tHit);
  col = mix(col, mix(vec3(0.05, 0.28, 0.08), vec3(0.35, 0.65, 0.2), smoothstep(0.2, 0.05, pd)), palm);
  float dif = max(dot(n, arSun()), 0.0);
  float sh = 1.0 - 0.5 * arShadow(p);
  col = col * (vec3(0.22, 0.27, 0.34) * (0.5 + 0.5 * n.y) + vec3(1.15, 1.05, 0.9) * dif * sh) + vec3(0.03, 0.05, 0.08);
  // the low beach shelf: flat-lit sand like the band drawn in the water, so the two read as one clean beach
  return mix(col, vec3(0.97, 0.94, 0.84) * sh, smoothstep(0.45, 0.3, h));
}
/* the sailboat in its own frame (x across, y up, z ahead; the waterline at y = 0): distance along rd and colour */
vec4 arBoat(vec3 ro, vec3 rd, vec3 bp, vec2 hd) {
  vec3 o = ro - bp;
  vec3 lo = vec3(o.x * hd.y - o.z * hd.x, o.y, o.x * hd.x + o.z * hd.y);
  vec3 ld = vec3(rd.x * hd.y - rd.z * hd.x, rd.y, rd.x * hd.x + rd.z * hd.y);
  float b = dot(lo - vec3(0.0, 3.5, 0.0), ld), c = dot(lo - vec3(0.0, 3.5, 0.0), lo - vec3(0.0, 3.5, 0.0)) - 30.0;
  if (b > 0.0 && c > 0.0 || b * b < c) return vec4(1e9); // bounding sphere
  vec4 res = vec4(1e9);
  // hull: half an ellipsoid above the water
  vec3 s = vec3(1.0, 0.75, 3.0);
  vec3 eo = lo / s, ed = ld / s;
  float A = dot(ed, ed), B = dot(eo, ed), C = dot(eo, eo) - 1.0, D = B * B - A * C;
  if (D > 0.0) {
    float t = (-B - sqrt(D)) / A;
    vec3 q = lo + ld * t;
    if (t > 0.0 && q.y > 0.0) {
      vec3 n = normalize(q / (s * s));
      vec3 hc = q.y > 0.5 ? vec3(0.85, 0.72, 0.55) : vec3(0.97, 0.98, 1.0); // teak deck, white topsides
      res = vec4(t, hc * (0.55 + 0.5 * max(n.y * 0.6 + n.x * -0.3 + 0.3, 0.0)));
    }
  }
  // sails: a mainsail and a jib in the centre plane, a little sheeted out
  vec2 sp = normalize(vec2(1.0, 0.55));
  float den = dot(ld.xz, sp);
  if (abs(den) > 1e-4) {
    float t = -dot(lo.xz, sp) / den;
    vec3 q = lo + ld * t;
    float y = q.y - 0.7, z = q.z, top = 7.0;
    float main = step(0.0, y) * step(y, top) * step(z, 0.8) * step(0.8 - 2.6 * (1.0 - y / top), z);
    float jib = step(0.0, y) * step(y, top * 0.85) * step(0.9, z) * step(z, 0.9 + 2.2 * (1.0 - y / (top * 0.85)));
    if (t > 0.0 && t < res.x && main + jib > 0.0) {
      float lit = abs(dot(vec3(sp.x, 0.0, sp.y), vec3(arSun().x * hd.y - arSun().z * hd.x, 0.0, arSun().x * hd.x + arSun().z * hd.y)));
      res = vec4(t, vec3(0.92, 0.95, 1.0) * (0.75 + 0.3 * lit) + 0.04 * (1.0 - y / top));
    }
  }
  return res;
}
void main() {
  vec2 q = uv();
  // three shots per 100 s cycle: low swoop (0-0.33), crane up to the god's-eye spiral (0.45-0.62), telephoto (0.8-0.94)
  float cyc = fract(uTime / 100.0);
  float hi = smoothstep(0.33, 0.45, cyc) - smoothstep(0.62, 0.74, cyc);
  float tele = smoothstep(0.72, 0.8, cyc) - smoothstep(0.94, 1.0, cyc);
  float bz = uTime * AR_SPEED + 34.0;
  vec3 bp = vec3(arLane(bz), 0.0, bz);
  vec2 hd = normalize(vec2(arLaneD(bz), 1.0));
  float zc = uTime * AR_SPEED;
  // this cycle's hero is ahead of the swoop; the next one is the telephoto's subject (swapped while looking down)
  float nc = floor(uTime / 100.0);
  vec2 h0 = arHero(nc * AR_ISLE + 150.0), h1 = arHero(nc * AR_ISLE + 450.0);
  vec2 hs = mix(h0, h1, smoothstep(0.55, 0.7, cyc));
  float side = hs.x / 64.0;
  vec2 hero = vec2(hs.x + arLane(hs.y), hs.y);
  vec3 ro = vec3(arLane(zc) + side * mix(-6.0, -14.0, tele) + 2.0 * sin(uTime * 0.1), mix(5.0 + 1.2 * sin(uTime * 0.13), 16.0, tele), zc);
  vec2 gt = mix(bp.xz, hero, 0.4); // the god's-eye view circles over the boat and the hero's reef
  ro = mix(ro, vec3(gt.x, 85.0, gt.y - 12.0), hi);
  vec3 fLow = normalize(mix(bp + vec3(0.0, 2.5, 12.0), vec3(hero.x, 6.0, hero.y), 0.35) - ro);
  vec3 fTele = normalize(vec3(hero.x, 7.0, hero.y) - ro);
  float a = uTime * 0.05;
  vec3 fHi = normalize(vec3(gt.x + sin(a) * 14.0, 0.0, gt.y + cos(a) * 14.0) - ro);
  vec3 fwd = normalize(mix(mix(fLow, fTele, tele), fHi, hi));
  ro.y = max(ro.y, arHeight(ro.xz) + 3.0); // safety only: the channel keeps the low path over open water
  mat3 cam = lookAt(ro, ro + fwd);
  vec3 rd = cam * normalize(vec3(q, mix(mix(1.45, 3.4, tele), 1.2, hi)));

  // march the land between the peak plane and the sea (or the peak plane on the way up)
  float d = rd.y < 0.0 ? max((AR_TOP - ro.y) / rd.y, 0.0) : 0.0;
  float tEnd = rd.y < 0.0 ? -ro.y / rd.y : (ro.y < AR_TOP ? (AR_TOP - ro.y) / max(rd.y, 1e-3) : 0.0);
  tEnd = min(tEnd, 330.0);
  // bounding volumes: the minor islands live below AR_MINOR and within AR_NEAR; only the two heroes reach past them
  vec2 wm = vec2(rd.y < 0.0 ? max((AR_MINOR - ro.y) / rd.y, 0.0) : 0.0, rd.y > 0.0 ? (AR_MINOR - ro.y) / rd.y : 1e9);
  wm.y = min(wm.y, AR_NEAR);
  vec2 w0 = arSlab(ro, rd, vec2(h0.x + arLane(h0.y), h0.y)), w1 = arSlab(ro, rd, vec2(h1.x + arLane(h1.y), h1.y));
  float hit = -1.0, dl = d, dhl = 1e9;
  float lip = 1.0 / (max(-rd.y, 0.0) + 1.5 * length(rd.xz)); // height gap to safe step: slopes stay under 1.5, steep rays close in fast
  for (int i = 0; i < 22; i++) {
    if (!(d >= wm.x && d <= wm.y) && !(d >= w0.x && d <= w0.y) && !(d >= w1.x && d <= w1.y)) {
      float nx = 1e9; // on to the next window ahead
      if (wm.x > d) nx = wm.x;
      if (w0.x > d) nx = min(nx, w0.x);
      if (w1.x > d) nx = min(nx, w1.x);
      d = nx;
    }
    if (d > tEnd) break;
    vec3 p = ro + rd * d;
    float e = arField(p.xz, smoothstep(130.0, 230.0, d));
    float cl = p.y - arHUp(e);
    // no land within -e / |grad e| of here, nor within cl / (1 + slope) of the highest the ridges could reach
    if (e < 0.0 || cl > 0.3) {
      // the field climbs at most 1/16 per unit: stride until it could reach a value whose land stands as high as the ray
      float st = (arEMax(p.y) - e) * 16.0;
      if (rd.y < 0.0) st = (arEMax(max(p.y + rd.y * st, 0.0)) - e) * 16.0; // as high as the ray at the end of the stride
      d += max(max(st, cl * lip * 0.6), 0.03 * d + 0.03);
    } else {
      float dh = p.y - arH(e, p.xz);
      if (dh < 0.004 * d) { hit = d; break; }
      dl = d;
      dhl = dh;
      d += max(dh * lip, 0.004 * d + 0.03);
    }
  }
  if (hit < 0.0 && dhl < 0.03 * dl && dl < tEnd) hit = dl; // out of steps while skimming a ridge: call it a hit, not a hole
  if (hit > 0.0) { // one bisection: crisp shorelines and ridges
    float m = 0.5 * (dl + hit);
    vec3 p = ro + rd * m;
    if (p.y - arHeight(p.xz) < 0.0) hit = m;
  }
  vec4 boat = arBoat(ro, rd, bp, hd);
  vec3 col;
  float tHit = 1e9;
  if (hit > 0.0) {
    tHit = hit;
    col = arLand(ro + rd * hit, hit);
  } else if (rd.y < 0.0) {
    tHit = -ro.y / rd.y;
    vec3 p = ro + rd * tHit;
    vec2 e2 = arField2(p.xz, smoothstep(130.0, 230.0, tHit));
    float e = max(e2.y, min(e2.x, -0.12)); // the carved channel shows as lagoon where it cuts an island's reef
    float depth = max(-arH(e, p.xz), 0.0);
    float near = exp(-tHit * 0.012);
    // the seabed seen through the water: sand ripples, coral heads, caustics, all faded by depth and distance
    float clear = exp(-depth * 0.55) * near;
    vec3 bed = vec3(0.93, 0.9, 0.76);
    if (clear > 0.03) { // lagoon floor up close: sand ripples, coral heads, caustics
      bed *= 0.95 + 0.05 * sin(dot(p.xz, vec2(2.3, 1.1)) + sin(p.x * 0.4) * 3.0) * near;
      float coral = smoothstep(0.6, 0.72, noise(p.xz * 0.42 + 11.0)) * smoothstep(0.05, 0.25, -e);
      bed = mix(bed, vec3(0.38, 0.42, 0.3), coral * 0.8);
      float ca = abs(noise(p.xz * 0.9 + uTime * 0.25) - noise(p.xz * 1.1 - vec2(uTime * 0.2, 3.0)));
      bed += vec3(0.6, 0.65, 0.5) * sq(sq(1.0 - min(ca * 3.0, 1.0)) * (1.0 - min(ca * 3.0, 1.0))) * clear;
    }
    vec3 wcol = mix(vec3(0.30, 0.92, 0.86), vec3(0.04, 0.62, 0.80), smoothstep(0.3, 2.2, depth));
    wcol = mix(wcol, vec3(0.02, 0.20, 0.52), smoothstep(2.0, 6.0, depth)); // a sharp reef edge into deep blue
    wcol = mix(wcol, wcol * bed * 1.25, clear * 0.75);
    wcol = mix(wcol, vec3(0.97, 0.94, 0.84), smoothstep(-0.07, -0.04, e)); // the beach: a band of constant field width
    wcol = mix(wcol, vec3(0.22, 0.48, 0.2), smoothstep(0.1, 0.2, e)); // a far minor island, past the march: flat in the haze
    float sh = 1.0 - 0.45 * smoothstep(0.64, 0.92, noise((p.xz + arSun().xz / arSun().y * AR_CLOUD) * 0.018 + vec2(uTime * 0.012, 3.0))); // one octave of arShadow: soft enough on water
    wcol *= sh;
    // waves: cheap normal from two lookups, calmer far away so it does not alias
    vec2 w = p.xz * 0.45 + vec2(uTime * 0.3, uTime * 0.2);
    float amp = 0.12 * (0.6 + 0.4 * near);
    vec3 n = normalize(vec3((noise(w) - 0.5) * amp, 1.0, (noise(w * 1.7 + 5.1) - 0.5) * amp));
    vec3 r = reflect(rd, n);
    float fres = 0.03 + 0.7 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    vec3 env = arSkyBase(r);
    col = mix(wcol, env, fres);
    float g = max(dot(r, arSun()), 0.0);
    col += vec3(1.0, 0.95, 0.85) * (pow(g, 400.0) * 1.6 + pow(g, 24.0) * 0.2) * sh; // the sun's glitter path
    col += vec3(0.9, 1.0, 0.95) * smoothstep(0.8, 0.97, noise(w * 2.3 + 3.0)) * (1.0 - fres) * near * 0.22 * sh; // lens-free sparkle on the shallows
    // surf: a breaking line on the reef crest and a swash band on the beach
    float fz = noise(p.xz * 0.8 + vec2(uTime * 0.5, 0.0));
    float surf = exp(-sq((e + 0.3) / 0.05)) * (0.55 + 0.6 * fz);
    surf += exp(-sq((e + 0.075) / 0.012)) * (0.5 + 0.5 * fz); // swash where the beach meets the lagoon
    // the boat's wake: two Kelvin arms and a churned centre line behind the hull
    vec2 v = p.xz - bp.xz;
    float back = -dot(v, hd), acr = abs(dot(v, vec2(hd.y, -hd.x)));
    if (back > -3.0 && back < 36.0) {
      float bk = max(back, 0.0);
      float arm = exp(-sq((acr - bk * 0.34) / (0.4 + bk * 0.05))) * exp(-bk * 0.09);
      float trail = exp(-sq(acr / (0.7 + bk * 0.03))) * exp(-bk * 0.05);
      surf += (arm * 0.5 + trail * 0.8) * (0.5 + 0.5 * noise(v * 1.5 + uTime)) * smoothstep(-3.0, 0.0, back);
    }
    col = mix(col, vec3(0.97, 0.99, 1.0), clamp(surf, 0.0, 1.0) * near * 0.9 + clamp(surf, 0.0, 1.0) * 0.1);
  } else {
    col = arSky(ro, rd);
  }
  if (boat.x < tHit) { tHit = boat.x; col = boat.yzw; }
  if (tHit < 1e8) {
    float hz = 1.0 - exp(-max(tHit - 40.0, 0.0) * 0.0045);
    col = mix(col, vec3(0.80, 0.92, 1.0), max(hz, smoothstep(260.0, 330.0, tHit)));
  }
  // from above the deck the cumulus float over the scene, fading out where the camera flies through them
  if (ro.y > AR_CLOUD && rd.y < 0.0) {
    float tc = (AR_CLOUD - ro.y) / rd.y;
    if (tc < tHit) {
      vec4 cl = arCloudCol(ro.xz + rd.xz * tc, rd, false);
      col = mix(col, cl.rgb, cl.a * 0.45 * smoothstep(4.0, 20.0, tc)); // thin from above: the islands stay readable through them
    }
  }
  col *= 1.0 + 0.03 * (0.5 - 0.5 * cos(6.2832 * max(-log(max(uPulse, 0.002)) / 5.0, 0.0))); // a slow swell, half a beat wide (a raw uPulse flashed on the beat)
  col = max(col, 0.0);
  { vec3 o = max(col - 0.85, 0.0); col += o / (1.0 + 6.0 * o) - o; } // soft shoulder above 0.85: highlights roll off, no hard clip
  gl_FragColor = vec4(pow(col, vec3(0.92)), 1.0);
}
` };
