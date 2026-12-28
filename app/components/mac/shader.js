// The Macintosh 128K (Manock & Oyama, 1984), as a distance field, drawn in the homepage field's dots.
// Centimetres. The outside is Apple's 34.5 × 24.6 × 27.6 and the raster is 72 dpi (512 × 342 px =
// 18.06 × 12.07 cm). The front's features were measured off a 3/4 photograph of a 512K (the same case),
// with its perspective undone: x from the middle, y from the floor.
// Origin at the middle of the foot, y up, the screen facing +z.
//
// One full-screen pass. Each fragment marches the ray through its dot's centre: the body is shaded,
// then thresholded against an 8 × 8 Bayer matrix, so it is made of the same dots as the field round
// it. Where that ray lands on the glass, the fragment's own ray reads the tube instead, so the raster's
// pixels stay crisp at any distance: that is what the dive flies into.
//
// The era's disks (3.5", 9.0 × 9.4 × 0.33 cm) are in the same pass, in the same dots: each is marched
// on its own inside a sphere round it, and the nearer of it and the case wins, so one going into the
// slot disappears behind the bezel.

/** The case's measures, shared with mac.js (the camera's framing and the hit test). Half sizes are [x, y]. */
export const MAC = {
  W: 24.6,
  H: 34.5,
  D: 27.6,
  FOOT: 0.5, // the plinth it stands on, set in: the shadow line under it
  R: 1.4, // the case's edges
  BEZEL: 2.6, // the front bezel's depth: the seam round the sides and top is this far back
  CHIN: 4.5, // the bezel stops this high; under it the base is set back to the seam
  LIP: 0.7, // how round the bezel's bottom edge rolls over the base
  RECESS: 2.8, // from the face back to the glass
  SC: [0, 22.9], // the screen's centre on the front
  OPEN: [10.15, 8.25], // the bezel's opening at the face…
  GLASS: [9.45, 7.4], // …narrowing (chamfered walls) to the glass
  RASTER: [9.03, 6.035], // half of 18.06 × 12.07
  DRIVE: [5.18, 9.6], // the floppy drive's shallow surround, right of centre under the screen
  DRIVE_H: [5.58, 1.1],
  SLOT: [4.95, 9.75], // the slot…
  SLOT_H: [4.55, 0.21],
  MOUTH: [8.25, 10.07], // …taller at its right end, where the disk goes in
  MOUTH_H: [1.25, 0.53],
  EJECT: [10.2, 9.1], // the paper-clip hole
  LOGO: [-8.9, 7.9], // the badge the apple sits in, lined up under the screen's left edge
  LOGO_H: 0.88,
  APPLE: 1.25, // the apple's scale: cm per unit of appleOf (about 1.1 units tall, leaf and all)
  KEYS: [6.15, 2.2], // on the base, under the chin: the keyboard's panel…
  KEYS_H: [2.3, 1.15],
  JACK: [7.2, 2.3], // …and its jack
  JACK_H: [0.5, 0.42],
  VENT_Y: 2.1, // the vents low on the sides: the first slot's height,
  VENT_P: 0.62, // their pitch
  VENT_N: 8,
  VENT_Z: [-11.0, 9.6], // and how far they run, back to front
  TAPER_X: 0.05, // the back case narrows toward the rear…
  TAPER_Y: 0.025, // …and its top drops a little
  HALO: 6, // how far round the case the clearing is looked for
};
/** A 3.5" disk: half sizes (cm). */
export const DISK = { W: 4.5, H: 4.7, T: 0.165 };
/** How many disks one frame draws. */
export const MAX_DISKS = 8;

MAC.ZF = MAC.D / 2;
MAC.ZG = MAC.ZF - MAC.RECESS;
MAC.ZB = MAC.ZF - MAC.BEZEL;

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
uniform vec2  uRaster;              // the lit area's half size on the glass (cm): RASTER, or grown to cover the glass
uniform float uFlat;                // 0..1: the glass flattening as the camera arrives
uniform float uResolve;             // 0..1: the tube becoming the page
uniform int   uResolveStyle;        // 0 bayer, 1 sweep, 2 fade
uniform float uLive;                // 1: the page itself lies under the canvas (live.js): resolved, the screen clears
uniform sampler2D uBitsM, uGlowM;   // a phone's: the page as the window will show it (its layout, in the match window)
uniform float uBox;                 // raster px: half the width of the page at rest, narrowing to the window's
uniform float uReflow;              // 0..1: the page at rest giving way, cell by cell, to the window's layout
uniform int   uLogo;                // 0 none, 1 the rainbow apple, 2 in the field's ink

#define MAX_DISKS ${MAX_DISKS}
uniform int   uDiskN;
uniform vec4  uDisk[MAX_DISKS];     // centre (cm), tilt (rad): 0 upright, label to the camera; -π/2 flat, label up
uniform vec4  uDiskB[MAX_DISKS];    // scale (1 = a real disk beside the Mac), fade (the axis fades toward the
                                    // sides, and the disks with it), off the axis 0..1, unused
uniform float uDiskTone;
uniform float uDiskClear;           // cm of clearing round a disk in flight (none on the axis: its line and labels are there)

const float W = ${f(MAC.W)}, H = ${f(MAC.H)}, D = ${f(MAC.D)}, FOOT = ${f(MAC.FOOT)}, R = ${f(MAC.R)};
const float CHIN = ${f(MAC.CHIN)}, LIP = ${f(MAC.LIP)};
const float ZF = ${f(MAC.ZF)}, ZG = ${f(MAC.ZG)}, ZB = ${f(MAC.ZB)};
const vec2 SC = ${v2(MAC.SC)}, OPEN = ${v2(MAC.OPEN)}, GLASS = ${v2(MAC.GLASS)}, RASTER = ${v2(MAC.RASTER)};
const vec2 DRIVE = ${v2(MAC.DRIVE)}, DRIVE_H = ${v2(MAC.DRIVE_H)}, SLOT = ${v2(MAC.SLOT)}, SLOT_H = ${v2(MAC.SLOT_H)};
const vec2 MOUTH = ${v2(MAC.MOUTH)}, MOUTH_H = ${v2(MAC.MOUTH_H)}, EJECT = ${v2(MAC.EJECT)};
const vec2 LOGO = ${v2(MAC.LOGO)}, KEYS = ${v2(MAC.KEYS)}, KEYS_H = ${v2(MAC.KEYS_H)}, JACK = ${v2(MAC.JACK)}, JACK_H = ${v2(MAC.JACK_H)};
const float LOGO_H = ${f(MAC.LOGO_H)}, APPLE = ${f(MAC.APPLE)};
const float VENT_Y = ${f(MAC.VENT_Y)}, VENT_P = ${f(MAC.VENT_P)}, VENT_LAST = ${f(MAC.VENT_N - 1)};
const vec2 VENT_Z = ${v2(MAC.VENT_Z)};
const vec2 DISK = vec2(${f(DISK.W)}, ${f(DISK.H)});
const float DISK_T = ${f(DISK.T)};
const float DISK_BOUND = 6.6;       // a sphere round a disk: its corners are 6.5 away
const float TAPER_X = ${f(MAC.TAPER_X)}, TAPER_Y = ${f(MAC.TAPER_Y)}, HALO_CM = ${f(MAC.HALO)};

float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float sdRoundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// a lens, pointed at both ends along y: half width r - d, half length sqrt(r² - d²)
float sdVesica(vec2 p, float r, float d) {
  p = abs(p);
  float b = sqrt(r * r - d * d);
  return ((p.y - b) * d > p.x * b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}
float smax(float a, float b, float k) {
  float h = clamp(0.5 - 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) + k * h * (1.0 - h);
}
// cut a recess \`depth\` deep, shaped by the 2D distance s, into the face at z = face
float recess(float d, float s, float face, float depth, float z) {
  return max(d, -max(s, face - depth - z));
}

// The apple (Janoff, 1977), only its sign is used: two lobes up top, two below, the bite on the right,
// the leaf apart and leaning right. About a unit wide, centred on the whole (leaf included).
float appleOf(vec2 q) {
  q.y += 0.1;
  vec2 m = vec2(abs(q.x), q.y);
  float body = min(length(m - vec2(0.18, 0.08)) - 0.28, length(m - vec2(0.16, -0.2)) - 0.26);
  body = min(body, (length((q - vec2(0.0, -0.03)) / vec2(0.43, 0.36)) - 1.0) * 0.36);
  body = max(body, -(length(q - vec2(0.53, 0.06)) - 0.18));
  vec2 l = q - vec2(0.07, 0.5);
  float leaf = sdVesica(vec2(dot(l, vec2(0.7071, -0.7071)), dot(l, vec2(0.7071))), 0.218, 0.148);
  return min(body, leaf);
}
// its six stripes, green (and the leaf) at the top to blue at the bottom
vec3 appleColor(vec2 q) {
  float y = q.y + 0.1;
  if (y > 0.22) return vec3(0.380, 0.733, 0.275);
  if (y > 0.08) return vec3(0.992, 0.722, 0.153);
  if (y > -0.06) return vec3(0.961, 0.510, 0.122);
  if (y > -0.2) return vec3(0.878, 0.227, 0.243);
  if (y > -0.33) return vec3(0.588, 0.239, 0.592);
  return vec3(0.0, 0.616, 0.863);
}

float shellOf(vec3 p) {
  float s = clamp(-p.z / (D * 0.5), 0.0, 1.0);
  vec3 q = p;
  q.x /= 1.0 - TAPER_X * s;
  q.y = FOOT + (p.y - FOOT) / (1.0 - TAPER_Y * s);
  return sdRoundBox(q - vec3(0.0, (H + FOOT) * 0.5, 0.0), vec3(W * 0.5, (H - FOOT) * 0.5, D * 0.5), R);
}

bool nearVents(vec3 p) {
  return abs(p.x) > W * 0.5 - 1.5 && p.y < VENT_Y + VENT_P * VENT_LAST + 1.0;
}
// a stack of slots in the side's (z, y): the nearest one
float ventOf(vec3 p) {
  float vy = p.y - VENT_Y;
  float k = clamp(floor(vy / VENT_P + 0.5), 0.0, VENT_LAST);
  vec2 c = vec2(p.z - (VENT_Z.x + VENT_Z.y) * 0.5, vy - k * VENT_P);
  return sdRoundRect(c, vec2((VENT_Z.y - VENT_Z.x) * 0.5, 0.11), 0.1);
}
float slotOf(vec2 p) {
  return min(sdRoundRect(p - SLOT, SLOT_H, 0.12), sdRoundRect(p - MOUTH, MOUTH_H, 0.15));
}

// Every detail only takes material away, so skipping one far from it still gives a safe (shorter) step:
// the front's and the sides' details are only worked out near them.
float mapMac(vec3 p) {
  float shell = shellOf(p);
  // under the chin the base is set back to the seam, and the bezel's bottom edge rolls over it
  float under = sdRoundBox(p - vec3(0.0, CHIN - 10.0, ZB + 10.0), vec3(W, 10.0, 10.0), 0.35);
  float d = smax(shell, -under, LIP);
  // a plinth set in under it all: the shadow line it stands on
  d = min(d, sdRoundBox(p - vec3(0.0, FOOT * 0.5, -1.2), vec3(W * 0.5 - 1.0, FOOT * 0.5 + 0.02, 11.6), 0.2));
  // the hairline where the front bezel meets the back case, round the sides and the top
  d = max(d, -max(max(abs(p.z - ZB) - 0.05, -(shell + 0.1)), CHIN - p.y));

  if (p.z > ZG - 0.5) {
    // the screen's recess: the opening narrows from the face to the glass
    float t = clamp((p.z - ZG) / (ZF - ZG), 0.0, 1.0);
    d = max(d, -max(sdRoundRect(p.xy - SC, mix(GLASS, OPEN, t), mix(1.0, 1.4, t)), ZG - p.z));
    // the drive: a shallow surround, the slot and its mouth, the eject hole
    d = recess(d, sdRoundRect(p.xy - DRIVE, DRIVE_H, 0.3), ZF, 0.22, p.z);
    d = recess(d, slotOf(p.xy), ZF, 2.5, p.z);
    d = recess(d, length(p.xy - EJECT) - 0.12, ZF, 0.8, p.z);
    // the badge the apple sits in
    d = recess(d, sdRoundRect(p.xy - LOGO, vec2(LOGO_H), 0.35), ZF, 0.12, p.z);
    // on the base: the keyboard's panel and its jack
    d = recess(d, sdRoundRect(p.xy - KEYS, KEYS_H, 0.25), ZB, 0.15, p.z);
    d = recess(d, sdRoundRect(p.xy - JACK, JACK_H, 0.08), ZB, 1.5, p.z);
  }

  // the vents low down the sides, cut through the plastic
  if (nearVents(p)) d = max(d, -max(ventOf(p), -(shell + 0.35)));

  // the handle: a grip moulded into the top, at the back
  float topBack = FOOT + (H - FOOT) * (1.0 - TAPER_Y * 0.8);
  d = max(d, -sdRoundBox(p - vec3(0.0, topBack, -D * 0.5 + 2.8), vec3(W * 0.5 - 2.6, 1.5, 1.3), 0.6));
  return d;
}

// 0 plastic, 1 glass, 2 dark (inside the slot, the jack, the eject hole, the vents), 3 the apple. A hit lands within
// the march's tolerance of the surface, so the glass is "deep in the recess, clear of its walls", not
// "exactly on the glass plane", and the apple is "on the badge's floor".
int materialAt(vec3 p) {
  if (p.z < ZG + 0.6 && sdRoundRect(p.xy - SC, GLASS, 1.0) < -0.05) return 1;
  if (p.z < ZF - 0.3 && (slotOf(p.xy) < 0.05 || length(p.xy - EJECT) < 0.15)) return 2;
  if (p.z < ZB - 0.3 && sdRoundRect(p.xy - JACK, JACK_H, 0.08) < 0.05) return 2;
  if (nearVents(p) && ventOf(p) < 0.03 && shellOf(p) < -0.15) return 2;
  if (uLogo > 0 && p.z > ZF - 0.25 && p.z < ZF - 0.06 && appleOf((p.xy - LOGO) / APPLE) < 0.0) return 3;
  return 0;
}

// ---------- the disks ----------
// A disk's own frame: x right, y up (the shutter's edge), z out of the label. Tilted about x, and in a
// real disk's units: a distance there is uDiskB[i].x times as long in the world.

vec3 toDisk(int i, vec3 p) {
  vec3 q = p - uDisk[i].xyz;
  float c = cos(uDisk[i].w), s = sin(uDisk[i].w);
  return vec3(q.x, c * q.y + s * q.z, -s * q.y + c * q.z) / uDiskB[i].x;
}
vec3 toDiskDir(int i, vec3 v) {
  float c = cos(uDisk[i].w), s = sin(uDisk[i].w);
  return vec3(v.x, c * v.y + s * v.z, -s * v.y + c * v.z);
}
vec3 fromDisk(int i, vec3 n) {
  float c = cos(uDisk[i].w), s = sin(uDisk[i].w);
  return vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z);
}

const vec2 SHUTTER = vec2(-0.2, 3.25), SHUTTER_H = vec2(2.45, 1.55);   // the metal slide, across the top
const vec2 WINDOW = vec2(0.85, 3.3), WINDOW_H = vec2(0.5, 1.05);       // its window (closed: plastic behind)
const vec2 LABEL = vec2(0.0, -1.75), LABEL_H = vec2(3.65, 2.75);       // the paper label, on the front

// its outline: rounded corners, and the one cut at the top right
float diskShape(vec2 p) {
  return max(sdRoundRect(p, DISK, 0.3), (p.x + p.y - DISK.x - DISK.y) * 0.7071 + 0.42);
}

float diskOf(vec3 p) {
  vec2 w = vec2(diskShape(p.xy), abs(p.z) - DISK_T);
  float d = min(max(w.x, w.y), 0.0) + length(max(w, 0.0));
  d = recess(d, sdRoundRect(p.xy - SHUTTER, SHUTTER_H, 0.08), DISK_T, 0.03, abs(p.z));
  return recess(d, sdRoundRect(p.xy - LABEL, LABEL_H, 0.3), DISK_T, 0.02, p.z);
}

// 4 the plastic, 5 the shutter's metal, 6 the label
int diskMaterial(vec3 p) {
  if (sdRoundRect(p.xy - SHUTTER, SHUTTER_H, 0.08) < 0.0 && sdRoundRect(p.xy - WINDOW, WINDOW_H, 0.05) > 0.0) return 5;
  if (p.z > 0.0 && sdRoundRect(p.xy - LABEL, LABEL_H, 0.3) < 0.0) return 6;
  return 4;
}

vec3 diskNormal(int i, vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  const float e = 0.004;
  vec3 q = toDisk(i, p);
  vec3 n = k.xyy * diskOf(q + k.xyy * e) + k.yyx * diskOf(q + k.yyx * e) + k.yxy * diskOf(q + k.yxy * e) + k.xxx * diskOf(q + k.xxx * e);
  return fromDisk(i, normalize(n));
}

// How much disk i clears the field under the ray: round its outline on its own plane, fading out over
// uDiskClear cm. Only off the axis: on it, a clearing would cut the axis's line and dim the era's labels.
float diskClearing(int i, vec3 ro, vec3 rd) {
  if (uDiskClear <= 0.0 || uDiskB[i].z <= 0.0) return 0.0;
  vec3 o = toDisk(i, ro), d = toDiskDir(i, rd);
  if (abs(d.z) < 1e-4) return 0.0;
  vec2 q = (o + d * (-o.z / d.z)).xy;
  return (1.0 - smoothstep(0.4 * uDiskClear, uDiskClear, diskShape(q) * uDiskB[i].x)) * uDiskB[i].z;
}

// Disk i along the ray (-1: missed), inside the sphere round it.
float marchDisk(int i, vec3 ro, vec3 rd) {
  vec3 oc = ro - uDisk[i].xyz;
  float b = dot(oc, rd);
  float r = DISK_BOUND * uDiskB[i].x;
  float h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return -1.0;
  h = sqrt(h);
  float t = max(-b - h, 0.0), end = -b + h;
  for (int k = 0; k < 64; k++) {
    float d = diskOf(toDisk(i, ro + rd * t)) * uDiskB[i].x;
    if (d < 0.0004 * t) return t;
    t += d * 0.9;
    if (t > end) break;
  }
  return -1.0;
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

// The Mac's grey desktop at raster px p: a pixel lit where its column and row add up odd, box-filtered over
// the fragment's footprint (Quílez's filtered checker), so it stays crisp up close and turns an even grey,
// not moiré, once its pixels are smaller than the screen's.
float deskAt(vec2 p) {
  vec2 w = max(abs(dFdx(p)), abs(dFdy(p))) + 0.01;
  vec2 i = 2.0 * (abs(fract((p - 0.5 * w) * 0.5) - 0.5) - abs(fract((p + 0.5 * w) * 0.5) - 0.5)) / w;
  return 0.5 - 0.5 * i.x * i.y;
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
vec4 tube(vec3 rd, vec2 cell) {
  float tg = rd.z < -1e-4 ? (ZG - uCamPos.z) / rd.z : 1e4;
  vec2 g = (uCamPos + rd * tg).xy - SC;      // cm from the screen's centre
  vec2 sp = g / uRaster;                     // -1..1 across the raster
  float k = uCurve * (1.0 - uFlat);
  vec2 sd = sp * (1.0 + k * dot(sp, sp));    // the bulge of the tube
  vec2 uv = sd * 0.5 + 0.5;                  // y up
  vec2 tuv = vec2(uv.x, 1.0 - uv.y);         // texture rows run top to bottom
  vec2 cuv = clamp(tuv, 0.0, 1.0);

  float corner = max(uCorner * (1.0 - uFlat), 1e-3);
  float edge = sdRoundRect(sd * uRaster, uRaster, corner); // cm, > 0 outside the raster

  // the two pictures, split at the sweep's front (both read, then chosen: no derivatives in branches)
  float rowNew = step(cuv.y, uSweep);
  float lit = mix(texture(uBitsA, cuv).r, texture(uBitsB, cuv).r, rowNew);
  float glow = mix(texture(uGlowA, cuv).r, texture(uGlowB, cuv).r, rowNew);
  // a phone's dive: the desktop's page reflows, cell by cell, into the phone's layout, as its window
  // narrows to the phone's over the Mac's grey desktop (every other pixel lit)
  vec2 macPx = floor(cuv * vec2(512.0, 342.0));
  float off = abs(macPx.x + 0.5 - 256.0);
  float reflowed = step(bayer8(macPx) * 0.999 + 0.0005, uReflow);
  float desk = deskAt(tuv * vec2(512.0, 342.0));
  float onDesk = step(uBox, off);
  lit = mix(mix(lit, texture(uBitsM, cuv).r, reflowed), desk, onDesk);
  glow = mix(mix(glow, texture(uGlowM, cuv).r, reflowed), 0.5, onDesk);
  float sweeping = step(0.001, uSweep) * step(uSweep, 0.999);
  float beam = sweeping * exp(-abs(cuv.y - uSweep) * 140.0);

  float rowPx = tuv.y * 342.0;
  float scan = uScan * (1.0 - smoothstep(0.2, 0.55, fwidth(rowPx))); // only once the lines are big enough to see
  vec3 crt = mix(uGlass, uPhosphor, lit);
  crt += uPhosphor * (glow * uGlowAmt * 0.22 + beam * 0.5);
  crt *= 1.0 - scan * (0.5 - 0.5 * cos(6.2831853 * rowPx));

  // the resolve: the tube becomes the page
  float r = uResolve;
  if (uResolveStyle == 0) r = step(bayer8(macPx) * 0.999 + 0.0005, uResolve);
  else if (uResolveStyle == 1) r = step(cuv.y, uResolve);
  vec2 suv = (tuv - uWindow.xy) / uWindow.zw;
  vec3 page = texture(uSource, clamp(suv, 0.0, 1.0)).rgb;
  float inWindow = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
  r *= max(inWindow, step(255.75, uBox)); // a phone's desktop beside the window stays the Mac's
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
  // live: where the window has resolved, the canvas clears and the page under it shows, the glass flat
  float clear = uLive * r * inWindow * step(edge, 0.0) * step(0.999, uFlat);
  return vec4(c, 1.0 - clear);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 cell = floor(frag / uDot);
  float block = uSnap > 0.5 ? uDot * 8.0 : uDot;
  vec2 at = (floor(frag / block) + 0.5) * block;
  vec3 rdDot = rayDir(at);
  vec4 screen = tube(rayDir(frag), cell);

  float nearest;
  float t = march(uCamPos, rdDot, nearest);
  int disk = -1;
  float clearing = 0.0;
  for (int i = 0; i < MAX_DISKS; i++) {
    if (i >= uDiskN) break;
    clearing = max(clearing, diskClearing(i, uCamPos, rdDot) * uDiskB[i].y);
    float td = marchDisk(i, uCamPos, rdDot);
    if (td > 0.0 && (t < 0.0 || td < t)) {
      t = td;
      disk = i;
    }
  }
  if (t < 0.0) {
    // the field shows through, calmed in a clearing round the case (and the disks) so they read apart
    clearing = max(clearing, 1.0 - smoothstep(0.0, uHaloW, nearest));
    outColor = vec4(uBg, clearing * uHalo);
    return;
  }
  vec3 p = uCamPos + rdDot * t;
  bool dotOn = inShape(fract(frag / uDot) - 0.5);
  if (disk >= 0) {
    // the disk: its plastic, a paper label brighter still, and a metal shutter that catches the light
    vec3 n = diskNormal(disk, p);
    int dm = diskMaterial(toDisk(disk, p));
    float lum = uAmbient + (1.0 - uAmbient) * max(dot(n, uLight), 0.0);
    lum += uRim * pow(1.0 - max(dot(n, -rdDot), 0.0), 3.0);
    if (dm == 4) lum *= uDiskTone;
    else if (dm == 5) lum = mix(lum, 1.0, 0.6) + pow(max(dot(reflect(rdDot, n), uLight), 0.0), 16.0);
    else lum = mix(lum, 1.0, 0.8);
    lum = (lum - 0.5) * uContrast + 0.5 + uLevel;
    // toward the sides it fades out with the axis: the field shows through
    outColor = vec4(lum > bayer8(cell) && dotOn ? uInk : uBg, uDiskB[disk].y);
    return;
  }
  int mat = materialAt(p);
  if (mat == 1) {
    outColor = screen;
    return;
  }
  if (mat == 3) {
    // the apple is printed, not shaded: every dot on, in its stripes or in the ink
    vec3 c = uLogo == 1 ? appleColor((p.xy - LOGO) / APPLE) : uInk;
    outColor = vec4(dotOn ? c : uBg, 1.0);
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
  bool on = lum > bayer8(cell) && dotOn;
  outColor = vec4(on ? uInk : uBg, 1.0);
}
`;
