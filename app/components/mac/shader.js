// The Macintosh 128K (Manock & Oyama, 1984), as a distance field, drawn in the homepage field's dots.
// Centimetres, from MoMA's 34.9 × 24.8 × 27.3 and the 72 dpi raster (512 × 342 px = 18.06 × 12.07 cm).
// Origin at the middle of the foot, y up, the screen facing +z. No Apple logo.
//
// One full-screen pass. Each fragment marches the ray through its dot's centre: the body is shaded,
// then thresholded against an 8 × 8 Bayer matrix, so it is made of the same dots as the field round
// it. Where that ray lands on the glass, the fragment's own ray reads the tube instead, so the raster's
// pixels stay crisp at any distance: that is what the dive flies into.

/** The case's measures, shared with mac.js (the camera's framing and the hit test). */
export const MAC = {
  W: 24.6,
  H: 34.5,
  D: 27.6,
  FOOT: 1.0,
  R: 1.1,
  RECESS: 2.2,
  SC: [0, 23.8], // the screen's centre on the front
  OPEN: [10.5, 7.7], // the bezel's opening (half size) at the face…
  GLASS: [9.8, 6.9], // …narrowing to where it meets the glass
  RASTER: [9.03, 6.035], // half of 18.06 × 12.07
  SLOT_C: [3.6, 9.6], // the floppy drive, right of centre under the screen
  SLOT_H: [4.65, 0.36],
  TAPER_X: 0.05, // the back case narrows toward the rear…
  TAPER_Y: 0.025, // …and its top drops a little
  HALO: 6, // how far round the case the clearing is looked for
};
MAC.ZF = MAC.D / 2;
MAC.ZG = MAC.ZF - MAC.RECESS;

const f = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));
const v2 = ([x, y]) => `vec2(${f(x)}, ${f(y)})`;

export const VERTEX = /* glsl */ `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;

out vec4 outColor;

uniform vec2  uRes;                 // device px
uniform vec3  uCamPos, uCamRight, uCamUp, uCamFwd;
uniform float uTanH;                // tan(fov / 2)
uniform vec2  uShift;               // lens shift (NDC): where the camera's axis lands on the screen

uniform float uDot;                 // device px per dot
uniform float uSnap;                // 1: shade per 8 × 8 dots (the field's blocky look)
uniform int   uShape;               // 0 square, 1 circle, 2 triangle, 3 diamond
uniform vec3  uInk, uBg;
uniform vec3  uLight;
uniform float uAmbient, uContrast, uLevel, uRim, uAO, uHalo, uHaloW;

uniform sampler2D uBitsA, uBitsB;   // one bit, 512 × 342: the picture going and the one sweeping in
uniform sampler2D uGlowA, uGlowB;
uniform sampler2D uSource;          // the page at the viewport's resolution (the resolve)
uniform float uSweep;               // 0..1: how far down the new picture has been drawn
uniform vec3  uPhosphor, uGlass, uOutside;
uniform float uGlowAmt, uCurve, uCorner, uGlare, uScan;
uniform vec4  uWindow;              // the match window, texture space: x, y (top left), w, h
uniform float uFlat;                // 0..1: the glass flattening as the camera arrives
uniform float uResolve;             // 0..1: the tube becoming the page
uniform int   uResolveStyle;        // 0 bayer, 1 sweep, 2 fade

const float W = ${f(MAC.W)}, H = ${f(MAC.H)}, D = ${f(MAC.D)}, FOOT = ${f(MAC.FOOT)}, R = ${f(MAC.R)};
const float ZF = ${f(MAC.ZF)}, ZG = ${f(MAC.ZG)};
const vec2 SC = ${v2(MAC.SC)}, OPEN = ${v2(MAC.OPEN)}, GLASS = ${v2(MAC.GLASS)}, RASTER = ${v2(MAC.RASTER)};
const vec2 SLOT_C = ${v2(MAC.SLOT_C)}, SLOT_H = ${v2(MAC.SLOT_H)};
const float TAPER_X = ${f(MAC.TAPER_X)}, TAPER_Y = ${f(MAC.TAPER_Y)}, HALO_CM = ${f(MAC.HALO)};
const float SEAM_Z = ZF - 6.0;

float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float sdRoundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float shellOf(vec3 p) {
  float s = clamp(-p.z / (D * 0.5), 0.0, 1.0);
  vec3 q = p;
  q.x /= 1.0 - TAPER_X * s;
  q.y = FOOT + (p.y - FOOT) / (1.0 - TAPER_Y * s);
  return sdRoundBox(q - vec3(0.0, (H + FOOT) * 0.5, 0.0), vec3(W * 0.5, (H - FOOT) * 0.5, D * 0.5), R);
}

float mapMac(vec3 p) {
  float shell = shellOf(p);
  // a plinth set in under the shell: the shadow line it stands on
  float foot = sdRoundBox(p - vec3(0.0, FOOT * 0.5, -0.4), vec3(W * 0.5 - 1.0, FOOT * 0.5 + 0.02, D * 0.5 - 1.4), 0.3);
  float d = min(shell, foot);
  // the hairline where the front bezel meets the back case
  d = max(d, -max(abs(p.z - SEAM_Z) - 0.06, -(shell + 0.12)));
  // the screen's recess: the opening narrows from the face to the glass
  float t = clamp((p.z - ZG) / (ZF - ZG), 0.0, 1.0);
  float rect = sdRoundRect(p.xy - SC, mix(GLASS, OPEN, t), mix(1.1, 1.7, t));
  d = max(d, -max(rect, ZG - p.z));
  // the floppy slot
  d = max(d, -max(sdRoundRect(p.xy - SLOT_C, SLOT_H, 0.34), ZF - 2.0 - p.z));
  // the handle: a grip moulded into the top, at the back
  float topBack = FOOT + (H - FOOT) * (1.0 - TAPER_Y * 0.8);
  d = max(d, -sdRoundBox(p - vec3(0.0, topBack, -D * 0.5 + 2.8), vec3(W * 0.5 - 2.6, 1.5, 1.3), 0.6));
  return d;
}

// 0 plastic, 1 glass, 2 inside the floppy slot. A hit lands within the march's tolerance of the surface,
// so the glass is "deep in the recess, clear of its walls", not "exactly on the glass plane".
int materialAt(vec3 p) {
  if (p.z < ZG + 0.6 && sdRoundRect(p.xy - SC, GLASS, 1.1) < -0.05) return 1;
  if (p.z < ZF - 0.3 && sdRoundRect(p.xy - SLOT_C, SLOT_H, 0.34) < 0.05) return 2;
  return 0;
}

vec3 normalAt(vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  const float e = 0.004;
  return normalize(k.xyy * mapMac(p + k.xyy * e) + k.yyx * mapMac(p + k.yyx * e) + k.yxy * mapMac(p + k.yxy * e) + k.xxx * mapMac(p + k.xxx * e));
}

float aoAt(vec3 p, vec3 n) {
  float occ = 0.0, w = 1.0;
  for (int i = 1; i <= 5; i++) {
    float h = 0.25 * float(i);
    occ += (h - mapMac(p + n * h)) * w;
    w *= 0.6;
  }
  return clamp(1.0 - occ * 0.9, 0.0, 1.0);
}

vec2 boxHit(vec3 ro, vec3 rd, vec3 lo, vec3 hi) {
  vec3 inv = 1.0 / (rd + vec3(1e-7));
  vec3 t0 = (lo - ro) * inv, t1 = (hi - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  return vec2(max(max(tmin.x, tmin.y), tmin.z), min(min(tmax.x, tmax.y), tmax.z));
}

// The distance along the ray to the case (-1: missed), and how near it came as an angle (the clearing).
float march(vec3 ro, vec3 rd, out float nearest) {
  nearest = 1e9;
  vec3 m = vec3(HALO_CM);
  vec2 hb = boxHit(ro, rd, vec3(-W * 0.5, 0.0, -D * 0.5) - m, vec3(W * 0.5, H, D * 0.5) + m);
  if (hb.x > hb.y || hb.y < 0.0) return -1.0;
  float t = max(hb.x, 0.0);
  for (int i = 0; i < 120; i++) {
    vec3 p = ro + rd * t;
    float d = mapMac(p);
    if (t > 0.0) nearest = min(nearest, d / t);
    if (d < 0.0004 * t) return t;
    t += d * 0.85;
    if (t > hb.y) break;
  }
  return -1.0;
}

vec3 rayDir(vec2 px) {
  vec2 ndc = px / uRes * 2.0 - 1.0 - uShift;
  return normalize(uCamFwd + uCamRight * ndc.x * uTanH * (uRes.x / uRes.y) + uCamUp * ndc.y * uTanH);
}

float bayer8(vec2 c) {
  ivec2 q = ivec2(mod(c, 8.0));
  int x = q.x, y = q.y, xy = x ^ y;
  int v = ((xy & 1) << 5) | ((y & 1) << 4) | ((xy & 2) << 2) | ((y & 2) << 1) | ((xy & 4) >> 1) | ((y & 4) >> 2);
  return (float(v) + 0.5) / 64.0;
}

// inside the dot's shape? f runs -0.5..0.5 across the dot, y up
bool inShape(vec2 f) {
  if (uShape == 1) return length(f) < 0.5;
  if (uShape == 2) return f.y > -0.42 && abs(f.x) < (0.42 - f.y) * 0.6;
  if (uShape == 3) return abs(f.x) + abs(f.y) < 0.5;
  return true;
}

// The tube, read along the fragment's own ray: crisp pixels, the sweep, glow, scan lines, and the
// resolve into the page. Computed for every fragment (so its texture reads stay in uniform flow).
vec3 tube(vec3 rd, vec2 cell) {
  float tg = rd.z < -1e-4 ? (ZG - uCamPos.z) / rd.z : 1e4;
  vec2 g = (uCamPos + rd * tg).xy - SC;      // cm from the screen's centre
  vec2 sp = g / RASTER;                      // -1..1 across the raster
  float k = uCurve * (1.0 - uFlat);
  vec2 sd = sp * (1.0 + k * dot(sp, sp));    // the bulge of the tube
  vec2 uv = sd * 0.5 + 0.5;                  // y up
  vec2 tuv = vec2(uv.x, 1.0 - uv.y);         // texture rows run top to bottom
  vec2 cuv = clamp(tuv, 0.0, 1.0);

  float corner = max(uCorner * (1.0 - uFlat), 1e-3);
  float edge = sdRoundRect(sd * RASTER, RASTER, corner);   // cm, > 0 outside the raster

  // the two pictures, split at the sweep's front (both read, then chosen: no derivatives in branches)
  float rowNew = step(cuv.y, uSweep);
  float lit = mix(texture(uBitsA, cuv).r, texture(uBitsB, cuv).r, rowNew);
  float glow = mix(texture(uGlowA, cuv).r, texture(uGlowB, cuv).r, rowNew);
  float sweeping = step(0.001, uSweep) * step(uSweep, 0.999);
  float beam = sweeping * exp(-abs(cuv.y - uSweep) * 140.0);

  float rowPx = tuv.y * 342.0;
  float scan = uScan * (1.0 - smoothstep(0.2, 0.55, fwidth(rowPx))); // only once the lines are big enough to see
  vec3 crt = mix(uGlass, uPhosphor, lit);
  crt += uPhosphor * (glow * uGlowAmt * 0.22 + beam * 0.5);
  crt *= 1.0 - scan * (0.5 - 0.5 * cos(6.2831853 * rowPx));

  // the resolve: the tube becomes the page
  vec2 macPx = floor(cuv * vec2(512.0, 342.0));
  float r = uResolve;
  if (uResolveStyle == 0) r = step(bayer8(macPx) * 0.999 + 0.0005, uResolve);
  else if (uResolveStyle == 1) r = step(cuv.y, uResolve);
  vec2 suv = (tuv - uWindow.xy) / uWindow.zw;
  vec3 page = texture(uSource, clamp(suv, 0.0, 1.0)).rgb;
  float inWindow = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
  page = mix(uOutside, page, inWindow);
  vec3 inside = mix(crt, page, r);

  // outside the raster: dark glass, lit by the glow that spills past its edge
  vec3 margin = uGlass + uPhosphor * glow * uGlowAmt * 0.35 * exp(-max(edge, 0.0) / 0.4) * (1.0 - uFlat);
  vec3 c = mix(margin, inside, step(edge, 0.0));

  // glare off the convex glass, in dots: the light's highlight, and the room's ceiling in the top of the tube
  vec3 ng = normalize(vec3(sp * (0.18 + uCurve), 1.0));
  vec3 refl = reflect(rd, ng);
  float glare = pow(max(dot(refl, uLight), 0.0), 24.0) + 0.3 * smoothstep(0.1, 0.5, refl.y);
  glare *= uGlare * (1.0 - uFlat) * (1.0 - uResolve);
  c = mix(c, mix(c, uPhosphor, 0.55), step(bayer8(cell), glare));
  return c;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 cell = floor(frag / uDot);
  float block = uSnap > 0.5 ? uDot * 8.0 : uDot;
  vec2 at = (floor(frag / block) + 0.5) * block;
  vec3 rdDot = rayDir(at);
  vec3 screen = tube(rayDir(frag), cell);

  float nearest;
  float t = march(uCamPos, rdDot, nearest);
  if (t < 0.0) {
    // the field shows through, calmed in a clearing round the case so the two read apart
    outColor = vec4(uBg, (1.0 - smoothstep(0.0, uHaloW, nearest)) * uHalo);
    return;
  }
  vec3 p = uCamPos + rdDot * t;
  int mat = materialAt(p);
  if (mat == 1) {
    outColor = vec4(screen, 1.0);
    return;
  }
  float lum = 0.0;
  if (mat == 0) {
    vec3 n = normalAt(p);
    float diff = max(dot(n, uLight), 0.0);
    lum = uAmbient + (1.0 - uAmbient) * diff;
    lum *= mix(1.0, aoAt(p, n), uAO);
    lum += uRim * pow(1.0 - max(dot(n, -rdDot), 0.0), 3.0);
    lum = (lum - 0.5) * uContrast + 0.5 + uLevel;
  }
  bool on = lum > bayer8(cell) && inShape(fract(frag / uDot) - 0.5);
  outColor = vec4(on ? uInk : uBg, 1.0);
}
`;
