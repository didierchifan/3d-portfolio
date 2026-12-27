// The homepage's field (app/components/home): "/" draws it, /controls tunes it.
// The Bayer field from Codrops' "Interactive WebGL Backgrounds" demo, with the click ripples
// swapped for a pointer model that each variant supplies, and a hole + dithered tube to fall through.
import * as THREE from "three";
import { axisView, seeded, stepTravel, travelling } from "./travel";
import { CREST_GAP } from "./opening";

export const SHAPES = ["square", "circle", "triangle", "diamond"];
/**
 * Under the texts that float on the field (the how-to line, the name) the field runs at its own lower
 * level, calmer under the pointer, so they read clear of the dots. Fixed at the values last saved from
 * the lab's Lane folder (since removed).
 */
const CLEARING = { level: -0.38, calm: 0.25, feather: 64 };
const BEAM_STYLES = ["glow", "dither", "color dots"];

const hexToVec3 = (hex, out) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return out.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const VERTEX = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const fragment = (v) => /* glsl */ `
precision highp float;

uniform vec2  uResolution;  // device px
uniform float uDpr;
uniform float uTime;        // ambient drift clock (already scaled by drift speed)
uniform float uClock;       // real seconds
uniform float uPixelSize;   // device px per dither dot
uniform int   uShape;       // 0 square 1 circle 2 triangle 3 diamond
uniform vec3  uInk;
uniform vec3  uBg;
uniform float uLevel;       // ambient field brightness
uniform float uSnap;        // 1 = fields sampled per 8x8 cell (Codrops' blocky look), 0 = per dot
uniform vec3  uSeedOff;     // where the seed moves the noise

// the clearings under the texts that float on the field (the how-to line, the name, the Mac's project label)
#define BOXES 3
uniform float uHint;          // 0..1 how present they are (they fade with the axis during a trip)
uniform vec4  uBoxes[BOXES];  // their boxes on screen: centre xy, half size zw (centred CSS px, y up; z 0 = none)
uniform float uHintSoft;      // their feather, CSS px
uniform float uClearLevel;    // the field's level inside them
uniform float uClearCalm;     // share of the pointer's effect they take away

// the dive
uniform float uCam;         // camera distance to the plane, CSS px (<= 0 once inside the tube)
uniform float uF;           // camera distance at rest = focal length, CSS px
uniform float uHoleR;       // hole radius on the plane, CSS px (0 = closed)
uniform float uDotZoom;     // 0 dots stay screen-sized, 1 dots are glued to the plane
uniform float uArrive;      // 0..1 the end of the trip
uniform float uArriveMode;  // 0 fog closes in, 1 light floods from the far end
uniform vec3  uArriveColor; // the destination page's color

// the tube
uniform float uRim, uRimW, uRib, uRibSharp, uFolds, uTwist, uBend, uBendDepth;
uniform float uGrain, uLamps, uLampGlow, uFog, uNear, uWall, uTubeLevel, uTubeSnap, uDepthDark;

// the beams (the other ride)
uniform float uRide;        // 0 tube, 1 beams
uniform float uBeamStyle;   // 0 glow, 1 dither in the field's ink, 2 dither in the beams' colors
uniform float uBeamDist;    // how far the beams have come since the trip began, px
uniform float uBeamLen;     // streak length along depth, px (speed x shutter)
uniform float uBeamWarp;    // 0..1 speed share of the top speed
uniform float uBeamN;       // slots around
uniform int   uBeamLayers;
uniform float uBeamDensity, uBeamSpread, uBeamInner, uBeamWidth, uBeamFade, uBeamDepth, uBeamNear;
uniform float uBeamPrefill, uBeamHot, uBeamGain, uBeamBloom, uBeamHaze, uBeamSway, uBeamGrain, uBeamLevel;
uniform float uBeamTaper, uBeamSoft, uBeamFog;
uniform vec3  uBeamVoid, uBeamHazeCol, uBeamC1, uBeamC2, uBeamC3, uBeamC4;

// the lock screen's ripple (opening.js): it runs out through the field from where the slide ended
uniform vec4  uWave;      // where it set off (centred CSS px, y up), its front's radius (px), its strength (0 = none)
uniform vec4  uWaveForm;  // its crests' width (px), their light, the bend (px), how many
uniform vec3  uWaveCol;   // the colour the crests' dots take…
uniform float uWaveTint;  // …and how much of it
${v.uniforms ?? ""}

out vec4 fragColor;

// 2x2 Bayer with the coordinate reduced to 0/1 first: fract(x/2 + y*y*0.75) on raw coordinates
// loses precision on tall canvases and lights stray dots.
float Bayer2(vec2 a) { a = mod(floor(a), 2.0); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
#define Bayer4(a) (Bayer2(0.5 * (a)) * 0.25 + Bayer2(a))
#define Bayer8(a) (Bayer4(0.5 * (a)) * 0.25 + Bayer2(a))

float hash11(float n) { return fract(sin(n) * 43758.5453); }
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec3 p) {
  vec3 ip = floor(p); vec3 fp = fract(p);
  vec3 k = vec3(1.0, 57.0, 113.0);
  float n000 = hash11(dot(ip, k));
  float n100 = hash11(dot(ip + vec3(1, 0, 0), k));
  float n010 = hash11(dot(ip + vec3(0, 1, 0), k));
  float n110 = hash11(dot(ip + vec3(1, 1, 0), k));
  float n001 = hash11(dot(ip + vec3(0, 0, 1), k));
  float n101 = hash11(dot(ip + vec3(1, 0, 1), k));
  float n011 = hash11(dot(ip + vec3(0, 1, 1), k));
  float n111 = hash11(dot(ip + vec3(1, 1, 1), k));
  vec3 w = fp * fp * fp * (fp * (fp * 6.0 - 15.0) + 10.0);
  float y0 = mix(mix(n000, n100, w.x), mix(n010, n110, w.x), w.y);
  float y1 = mix(mix(n001, n101, w.x), mix(n011, n111, w.x), w.y);
  return mix(y0, y1, w.z) * 2.0 - 1.0;
}
float fbm(vec2 uv, float t) {
  vec3 p = vec3(uv * 4.0, t);
  float sum = 1.0, freq = 1.0;
  for (int i = 0; i < 5; ++i) { sum += vnoise(p * freq); freq *= 1.25; }
  return sum * 0.5 + 0.5;
}

float maskCircle(vec2 p, float cov) {
  float d = length(p - 0.5) - sqrt(cov) * 0.25;
  float aa = 0.5 * fwidth(d);
  return cov * (1.0 - smoothstep(-aa, aa, d * 2.0));
}
float maskTriangle(vec2 p, vec2 id, float cov) {
  if (mod(id.x + id.y, 2.0) > 0.5) p.x = 1.0 - p.x;
  float d = p.y - sqrt(cov) * (1.0 - p.x);
  return cov * clamp(0.5 - d / fwidth(d), 0.0, 1.0);
}
float maskDiamond(vec2 p, float cov) {
  return step(abs(p.x - 0.49) + abs(p.y - 0.49), sqrt(cov) * 0.564);
}

${v.glsl}

// The ripple's height d CSS px from where it set off: a crest at its front, then crests CREST_GAP
// widths behind it, each half the last.
float waveAt(float d) {
  float h = 0.0, a = 1.0;
  for (int i = 0; i < 4; ++i) {
    if (float(i) >= uWaveForm.w) break;
    float x = (d - uWave.z + float(i) * ${CREST_GAP.toFixed(2)} * uWaveForm.x) / uWaveForm.x;
    h += a * exp(-x * x);
    a *= 0.5;
  }
  return h * uWave.w;
}

// The tube's axis drifts sideways with depth, so the far end wanders; near walls stay centred.
vec2 bendAt(float rd) {
  float ph = uClock * 0.35 + uSeedOff.z + rd / uBendDepth * 1.7;
  return uBend * (1.0 - exp(-rd / uBendDepth)) * vec2(cos(ph), sin(ph * 1.3));
}

// Brightness of the tube wall seen through screen point pc (centred CSS px). A ray through pc meets
// the wall of a cylinder of radius uHoleR at distance rd = R·f/|pc| from the camera, so the centre of
// the screen is the far end (fog) and the edges are the walls rushing past (near fade).
float tubeFeed(vec2 pc) {
  float inside = 1.0 - smoothstep(-0.5 * uF, 0.5 * uF, uCam); // the bend waits until we are through the mouth
  vec2 q = pc;
  for (int i = 0; i < 3; ++i) q = pc - bendAt(uHoleR * uF / max(length(q), 1e-3)) * inside;
  float rd = uHoleR * uF / max(length(q), 1e-3);
  float w = rd - uCam; // distance past the mouth, along the tube
  float a = atan(q.y, q.x) / 6.2831853 + w * uTwist * 1e-4;

  float rib = pow(0.5 + 0.5 * cos(6.2831853 * w / uRib), uRibSharp);
  float fold = 0.5 + 0.5 * cos(6.2831853 * a * uFolds + 2.0 * sin(w / uRib * 0.4 + uClock * 0.8));
  vec2 ring = vec2(cos(6.2831853 * a), sin(6.2831853 * a)); // seamless around the tube
  float n = vnoise(vec3(ring * 0.8 * max(uFolds, 1.0), w / uRib * 0.6) + uSeedOff) * 0.5 + 0.5;
  float wall = mix(rib * (0.45 + 0.55 * fold), n, uGrain);

  // lamps: one per cell around and along, a few lit, slowly breathing
  vec2 lc = vec2(fract(a) * 12.0, w / (uRib * 1.5));
  vec2 lf = fract(lc) - 0.5;
  float h = hash21(floor(lc) + uSeedOff.xy);
  float lamp = step(1.0 - uLamps, h) * exp(-dot(lf, lf) * 10.0) * (0.65 + 0.35 * sin(uClock * 2.0 + h * 50.0));

  float fogD = uFog * (uArriveMode < 0.5 ? max(1.0 - uArrive, 0.02) : 1.0);
  float fog = exp(-rd / fogD);
  float near = smoothstep(uNear * 0.35, uNear, rd);
  float mouth = uRim * exp(-pow(w / uRimW, 2.0));
  float lit = mix(uDepthDark, 1.0, inside); // seen from outside, the hole is a dark well; inside, the tube lights up
  float v = (wall * uWall + lamp * uLampGlow) * fog * near * lit + mouth + uTubeLevel;

  if (uArriveMode > 0.5) {
    float reach = uArrive * uArrive * length(uResolution / uDpr);
    v += uArrive * 1.5 * (1.0 - smoothstep(0.0, max(reach, 1.0), length(q)));
  }
  return v;
}

// Dave Hoskins' hash: four randoms per beam per call.
vec4 hash42(vec2 p) {
  vec4 p4 = fract(p.xyxy * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}

// The beams' heat ramp: 0 the base, 1 tail, 2 mid, 3 core, 4 flash.
vec3 heat(vec3 base, float x) {
  vec3 c = mix(base, uBeamC1, clamp(x, 0.0, 1.0));
  c = mix(c, uBeamC2, clamp(x - 1.0, 0.0, 1.0));
  c = mix(c, uBeamC3, clamp(x - 2.0, 0.0, 1.0));
  return mix(c, uBeamC4, clamp(x - 3.0, 0.0, 1.0));
}

// Warp beams seen through screen point pc (centred CSS px). Returns their heat; haze is the glow at the
// screen's edges. Beams sit in slots around the vanishing point (a few layers of slots, each turned by
// its own offset); a pixel only checks its slot and the two on each side, so a beam's reach is capped
// at 2.2 slots across. A beam is the streak its point sweeps in depth from d to d + uBeamLen.
float beamHeat(vec2 pc, out float haze) {
  float inside = 1.0 - smoothstep(-0.5 * uF, 0.5 * uF, uCam);
  float lit = mix(uDepthDark, 1.0, inside); // from outside, the hole is still a dark well
  vec2 vp = uBeamSway * inside * vec2(cos(uClock * 0.31 + uSeedOff.z), sin(uClock * 0.43 + uSeedOff.x));
  vec2 q = pc - vp;
  float r = max(length(q), 1e-3);
  float turns = atan(q.y, q.x) / 6.2831853;
  float slot = 6.2831853 / uBeamN; // radians per slot
  float front = max(uCam, 0.0);    // nothing in front of the plane while we are still above it
  float I = 0.0, hot = 0.0;
  for (int l = 0; l < 8; ++l) {
    if (l >= uBeamLayers) break;
    float fl = float(l);
    // slot coordinate, kept in [0, N): with (turns + a sin() hash) * N here, Apple's GPU compiler held the
    // product at half precision (steps of 1/16 slot), which cut every beam into flat parallel bands.
    // Layers turn by the golden ratio, so they also spread evenly.
    float a = fract(turns + fract(fl * 0.6180339887 + uSeedOff.y * 0.0137)) * uBeamN;
    float sec = floor(a);
    for (int j = -2; j <= 2; ++j) {
      float id = sec + float(j);
      vec2 key = vec2(mod(id, uBeamN), fl * 31.0) + uSeedOff.xy;
      vec4 h = hash42(key);
      if (h.x > uBeamDensity) continue;
      float da = abs(a - (id + 0.2 + 0.6 * h.z)); // slots between the pixel and the beam
      if (da > 2.2) continue;
      vec4 g = hash42(key + 17.17);
      // born at the far end: a beam that started nearer stays hidden until it has wrapped once
      float phase = g.x * uBeamDepth;
      if (uBeamDist < phase && g.x < 1.0 - uBeamPrefill) continue;
      float d = uBeamNear + mod(phase - uBeamDist, uBeamDepth);
      float rho = uBeamSpread * mix(uBeamInner, 1.0, sqrt(h.y));
      float rh = rho * uF / d; // the head on screen
      float s = (rho * uF / r - d) / uBeamLen; // 0 at the head, 1 at the tail
      // half-width: the beam's thickness at the depth this radius shows (so it narrows to the centre),
      // then pinched toward the tail: a comet, not a bar
      float hwPx = uBeamWidth * min(r, rh) / rho * (1.0 - uBeamTaper * clamp(s, 0.0, 1.0));
      float hw = max(hwPx, 0.7);
      float thin = min(hwPx / 0.7, 1.0); // sub-pixel beams dim instead of thinning
      float aw = min(hw * uBeamSoft / (r * slot), 0.7);
      float halo = min(aw * 3.0, 0.8); // gone (~3%) by 1.5 slots, where the window starts cutting
      // (window edges in the usual order: GLSL leaves smoothstep with edge0 > edge1 undefined)
      float along = s < 0.0 ? exp(-((r - rh) * (r - rh)) / (hw * hw * uBeamSoft * uBeamSoft)) : pow(max(1.0 - s, 0.0), uBeamFade);
      float fade = smoothstep(uBeamNear, uBeamNear * 2.5, d)
                 * (1.0 - smoothstep(1.0 - uBeamFog, 1.0, (d - uBeamNear) / uBeamDepth))
                 * smoothstep(front, front + 200.0, d);
      float amp = (0.35 + 0.65 * h.w) * fade * thin * along * (1.0 - smoothstep(1.5, 2.2, da));
      float core = exp(-2.0 * (da * da) / (aw * aw));
      I += amp * (core + uBeamBloom * exp(-(da * da) / (halo * halo)));
      float hc = aw * 0.5;
      hot += amp * step(1.0 - uBeamHot, g.y) * exp(-2.0 * (da * da) / (hc * hc));
    }
  }
  // the edges of the screen glow, more as the speed climbs; the dark middle is never a clean circle
  float rn = r / (0.5 * length(uResolution / uDpr));
  rn += 0.08 * vnoise(vec3(q / r * 1.5, uClock * 0.2) + uSeedOff);
  haze = uBeamHaze * smoothstep(0.25, 1.0, rn) * (0.3 + 0.7 * uBeamWarp) * lit;
  float x = uBeamGain * (I + 1.3 * hot) * lit;
  if (uArriveMode < 0.5) {
    x *= 1.0 - uArrive;
    haze *= 1.0 - uArrive;
  } else {
    float reach = uArrive * uArrive * length(uResolution / uDpr);
    x += uArrive * 4.0 * (1.0 - smoothstep(0.0, max(reach, 1.0), r));
  }
  return x;
}

void main() {
  vec2 p0 = gl_FragCoord.xy - uResolution * 0.5; // centred device px
  float zoom = uF / max(uCam, 1.0);              // how much nearer the plane is than at rest
  bool tube = uHoleR > 0.0 && (uCam <= 0.0 || length(p0 / uDpr) < uHoleR * zoom);

  // dot grid: screen-sized in the tube; on the plane it can grow with the approach
  float gz = tube ? 1.0 : pow(zoom, uDotZoom);
  // the ripple bends the grid as a lens would: a crest's dots swell outwards from its middle
  vec2 pw = p0;
  if (uWave.w > 0.0 && !tube) {
    vec2 rel = p0 / uDpr - uWave.xy;
    float d = max(length(rel), 1e-3);
    float hw = 0.5 * uWaveForm.x;
    pw -= rel / d * uWaveForm.z * uDpr * (waveAt(d - hw) - waveAt(d + hw));
  }
  vec2 frag = tube ? p0 : warp(pw) / gz;

  float px = uPixelSize;
  vec2 dotId = floor(frag / px);
  vec2 dotUV = fract(frag / px);
  float cellPx = 8.0 * px;
  vec2 cellId = floor(frag / cellPx);
  // where every field is read: the dot's centre, or its 8x8 cell's centre
  vec2 s = mix((dotId + 0.5) * px, (cellId + 0.5) * cellPx, uSnap);

  float feed;
  vec3 ink = uInk;
  bool glow = false;
  vec3 glowCol = vec3(0.0);
  if (tube) {
    vec2 tp = (uTubeSnap > 0.5 ? s : (dotId + 0.5) * px) / uDpr;
    if (uRide > 0.5) {
      float haze;
      float x = beamHeat(uBeamStyle < 0.5 ? p0 / uDpr : tp, haze);
      feed = uBeamLevel + x + 0.35 * haze;
      if (uBeamStyle < 0.5) {
        glow = true;
        // seen from above, the hole is a well in the field's own background; inside, the void takes over
        float inside = 1.0 - smoothstep(-0.5 * uF, 0.5 * uF, uCam);
        vec3 base = mix(uBg * 0.55, uBeamVoid, inside);
        glowCol = heat(mix(base, uBeamHazeCol, clamp(haze, 0.0, 1.0)), x);
      } else if (uBeamStyle > 1.5) ink = heat(uBeamHazeCol, x);
    } else feed = tubeFeed(tp);
  } else {
    vec2 sScreen = s * gz;
    vec2 world = sScreen / zoom; // device px on the plane
    // the clearings stay on the screen (they don't fly with the plane), read from the same (snapped)
    // sample, so their edges dither in the field's own cells. Fields are read per cell, so a box grows
    // by half a cell: no cell that touches the text keeps its dots.
    float clear = 0.0;
    if (uHint > 0.0) {
      float pad = mix(0.5, 4.0, uSnap) * uPixelSize / uDpr;
      for (int i = 0; i < BOXES; ++i) {
        vec4 b = uBoxes[i];
        if (b.z <= 0.0) continue;
        vec2 d = abs(sScreen / uDpr - b.xy) - b.zw;
        float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
        clear = max(clear, (1.0 - smoothstep(pad, pad + max(uHintSoft, 1e-3), sd)) * uHint);
      }
    }
    float base = fbm(world / uResolution.y + uSeedOff.xy, uTime) * 0.5 + mix(uLevel, uClearLevel, clear);
    feed = mix(affect(base, sScreen / uDpr, frag), base, clear * uClearCalm);
    if (uHoleR > 0.0) feed += uRim * exp(-pow((length(world / uDpr) - uHoleR) / uRimW, 2.0));
    // the ripple's crests light the dots they cross (read per cell, like the clearings) and tint them
    if (uWave.w > 0.0) {
      float h = waveAt(length(sScreen / uDpr - uWave.xy));
      feed += uWaveForm.y * h;
      ink = mix(ink, uWaveCol, uWaveTint * clamp(h, 0.0, 1.0));
    }
  }

  float cov = step(0.5, feed + Bayer8(frag / px) - 0.5);
  float m;
  if      (uShape == 1) m = maskCircle(dotUV, cov);
  else if (uShape == 2) m = maskTriangle(dotUV, dotId, cov);
  else if (uShape == 3) m = maskDiamond(dotUV, cov);
  else                  m = cov;

  vec3 col = mix(uBg, ink, m);
  // the glow style skips the dots: smooth light under film grain, like the reference
  if (glow) col = glowCol + (hash42(gl_FragCoord.xy + fract(uClock * 7.0) * 97.0).x - 0.5) * uBeamGrain;
  // arrival: the screen dissolves, dot by dot, into the destination page's color
  if (Bayer8(p0 / px) < smoothstep(0.45, 1.0, uArrive)) col = uArriveColor;
  fragColor = vec4(col, 1.0);
}
`;

/**
 * Mounts the field on `canvas`. `look`, `params`, `knobs` are mutable objects the panel writes into;
 * the loop reads them every frame, so a slider never re-renders React. `travel` is the dive state.
 * `readable` keeps the last frame in the canvas between frames, for what pictures the page from
 * outside the loop (the phone's LiquidGlass: the slide and the clear glass keys); otherwise a read
 * between frames gets an empty canvas. `knobs.wave` and `knobs.opening` play the lock screen's
 * ripple (opening.js).
 */
export function createDither({ canvas, variant, look, params, knobs, travel, onFrame, readable = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: readable });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const f = (value) => ({ value });
  const uniforms = {
    uResolution: f(new THREE.Vector2()),
    uDpr: f(1),
    uTime: f(0),
    uClock: f(0),
    uPixelSize: f(4),
    uShape: f(0),
    uInk: f(new THREE.Vector3()),
    uBg: f(new THREE.Vector3()),
    uLevel: f(-0.65),
    uSnap: f(1),
    uSeedOff: f(new THREE.Vector3()),
    uHint: f(0), uBoxes: f([new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()]), uHintSoft: f(CLEARING.feather),
    uClearLevel: f(CLEARING.level), uClearCalm: f(CLEARING.calm),
    uCam: f(900),
    uF: f(900),
    uHoleR: f(0),
    uDotZoom: f(1),
    uArrive: f(0),
    uArriveMode: f(0),
    uArriveColor: f(new THREE.Vector3()),
    uRim: f(0), uRimW: f(1), uRib: f(1), uRibSharp: f(1), uFolds: f(0), uTwist: f(0), uBend: f(0), uBendDepth: f(1),
    uGrain: f(0), uLamps: f(0), uLampGlow: f(0), uFog: f(1), uNear: f(0), uWall: f(1), uTubeLevel: f(0),
    uTubeSnap: f(0), uDepthDark: f(0.35),
    uRide: f(0), uBeamStyle: f(0), uBeamDist: f(0), uBeamLen: f(40), uBeamWarp: f(0), uBeamN: f(64), uBeamLayers: f(5),
    uBeamDensity: f(0.3), uBeamSpread: f(600), uBeamInner: f(0.15), uBeamWidth: f(5), uBeamFade: f(1.5),
    uBeamDepth: f(6000), uBeamNear: f(150), uBeamPrefill: f(0), uBeamHot: f(0.2), uBeamGain: f(1.4),
    uBeamBloom: f(0.25), uBeamHaze: f(0.8), uBeamSway: f(40), uBeamGrain: f(0.06), uBeamLevel: f(-0.1),
    uBeamTaper: f(0.7), uBeamSoft: f(1.6), uBeamFog: f(0.6),
    uBeamVoid: f(new THREE.Vector3()), uBeamHazeCol: f(new THREE.Vector3()), uBeamC1: f(new THREE.Vector3()),
    uBeamC2: f(new THREE.Vector3()), uBeamC3: f(new THREE.Vector3()), uBeamC4: f(new THREE.Vector3()),
    uWave: f(new THREE.Vector4()), uWaveForm: f(new THREE.Vector4(40, 0, 0, 1)), uWaveCol: f(new THREE.Vector3()), uWaveTint: f(0),
  };

  const size = { w: 1, h: 1, dpr: 1, pixel: 4 };
  const instance = variant.create({ uniforms, params, size, THREE });

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: fragment(variant),
    uniforms,
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  const resize = () => {
    size.w = window.innerWidth;
    size.h = window.innerHeight;
    size.dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(size.dpr);
    renderer.setSize(size.w, size.h, false);
    uniforms.uResolution.value.set(Math.round(size.w * size.dpr), Math.round(size.h * size.dpr));
    uniforms.uDpr.value = size.dpr;
  };
  resize();
  window.addEventListener("resize", resize);

  // Pointer, in centred CSS px with y up (the shader's frame).
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, speed: 0, inside: false, seen: false, moved: 0 };
  let lastMove = 0;
  const toFrame = (e) => [e.clientX - size.w / 2, size.h / 2 - e.clientY];
  const onMove = (e) => {
    const [x, y] = toFrame(e);
    const now = performance.now();
    if (pointer.seen) {
      const dt = Math.max((now - lastMove) / 1000, 1 / 240);
      const dx = x - pointer.x, dy = y - pointer.y;
      pointer.vx = dx / dt;
      pointer.vy = dy / dt;
      pointer.moved += Math.hypot(dx, dy);
    }
    lastMove = now;
    pointer.x = x;
    pointer.y = y;
    pointer.inside = true;
    pointer.seen = true;
  };
  // A finger lifting, or the mouse leaving the window, takes the pointer away.
  const onUp = (e) => { if (e.pointerType !== "mouse") pointer.inside = false; };
  const onOut = (e) => { if (!e.relatedTarget) pointer.inside = false; };
  const onBlur = () => (pointer.inside = false);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onMove, { passive: true });
  window.addEventListener("pointerup", onUp, { passive: true });
  window.addEventListener("pointercancel", onUp, { passive: true });
  document.addEventListener("pointerout", onOut, { passive: true });
  window.addEventListener("blur", onBlur);

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  let seed = null;
  const away = { ...pointer };
  let raf = 0;
  let prev = performance.now();
  let clock = 0;
  let drift = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - prev) / 1000, 1 / 20);
    prev = now;
    clock += dt;
    // Reduced motion: the ambient field holds still; the pointer still answers, since the visitor drives it.
    if (!reduce.matches) drift += dt * look.drift;

    // velocity decays when the pointer rests (no move events arrive to zero it)
    const rest = Math.exp(-dt * 12);
    pointer.vx *= rest;
    pointer.vy *= rest;
    pointer.speed = Math.hypot(pointer.vx, pointer.vy);

    if (look.seed !== seed) {
      seed = look.seed;
      const rand = seeded(seed);
      uniforms.uSeedOff.value.set(rand() * 97, rand() * 97, rand() * 97);
    }

    size.pixel = Math.max(1, Math.round(look.pixelSize * size.dpr));
    const u = uniforms;
    u.uTime.value = drift;
    u.uClock.value = clock;
    u.uPixelSize.value = size.pixel;
    u.uShape.value = Math.max(0, SHAPES.indexOf(look.shape));
    hexToVec3(look.ink, u.uInk.value);
    hexToVec3(look.background, u.uBg.value);
    u.uLevel.value = look.level;
    u.uSnap.value = look.snap ? 1 : 0;

    const k = knobs.travel;
    const t = knobs.tunnel;
    stepTravel(travel, k, dt, reduce.matches);
    u.uCam.value = travel.cam;
    u.uF.value = k.fov;
    u.uHoleR.value = travel.holeR;
    u.uDotZoom.value = k.dotZoom;
    u.uArrive.value = travel.arrive;
    u.uArriveMode.value = k.arriveMode === "light" ? 1 : 0;
    hexToVec3(travel.color, u.uArriveColor.value);
    u.uRim.value = t.rim;
    u.uRimW.value = t.rimWidth;
    u.uRib.value = t.rib;
    u.uRibSharp.value = t.ribSharp;
    u.uFolds.value = t.folds;
    u.uTwist.value = t.twist;
    u.uBend.value = t.bend;
    u.uBendDepth.value = t.bendDepth;
    u.uGrain.value = t.grain;
    u.uLamps.value = t.lamps;
    u.uLampGlow.value = t.lampGlow;
    u.uFog.value = t.fog;
    u.uNear.value = t.near;
    u.uWall.value = t.wall;
    u.uTubeLevel.value = t.level;
    u.uTubeSnap.value = t.tubeSnap ? 1 : 0;
    u.uDepthDark.value = t.depthDark;

    const b = knobs.beams;
    if (b) {
      // the beams come at the camera's speed plus their own, times their speed knob; the streak is what one
      // sweeps while the shutter is open, left out of the speed knob so speed and length tune apart
      if (travelling(travel)) travel.dist += Math.max(travel.v + b.flow, 0) * b.speed * dt * k.speed;
      u.uRide.value = k.ride === "beams" ? 1 : 0;
      u.uBeamStyle.value = BEAM_STYLES.indexOf(b.style) < 0 ? 0 : BEAM_STYLES.indexOf(b.style);
      u.uBeamDist.value = travel.dist;
      u.uBeamLen.value = Math.max(travel.v + b.flow, 0) * b.shutter + Math.max(b.minLen, 1);
      u.uBeamWarp.value = Math.min(1, travel.v / Math.max(k.topSpeed, 1));
      u.uBeamN.value = Math.round(b.count);
      u.uBeamLayers.value = Math.round(b.layers);
      u.uBeamDensity.value = b.density;
      u.uBeamSpread.value = b.spread;
      u.uBeamInner.value = b.inner;
      u.uBeamWidth.value = b.width;
      u.uBeamFade.value = b.fade;
      u.uBeamDepth.value = b.depth;
      u.uBeamNear.value = b.near;
      u.uBeamPrefill.value = b.prefill;
      u.uBeamHot.value = b.hot;
      u.uBeamGain.value = b.gain;
      u.uBeamBloom.value = b.bloom;
      u.uBeamHaze.value = b.haze;
      u.uBeamSway.value = b.sway;
      u.uBeamGrain.value = b.grain;
      u.uBeamLevel.value = b.level;
      u.uBeamTaper.value = b.taper;
      u.uBeamSoft.value = b.soft;
      u.uBeamFog.value = b.fog;
      hexToVec3(b.void, u.uBeamVoid.value);
      hexToVec3(b.hazeColor, u.uBeamHazeCol.value);
      hexToVec3(b.tail, u.uBeamC1.value);
      hexToVec3(b.mid, u.uBeamC2.value);
      hexToVec3(b.core, u.uBeamC3.value);
      hexToVec3(b.flash, u.uBeamC4.value);
    } else u.uRide.value = 0;

    // client px, measured by Home.jsx whenever a text's box changes
    const boxes = knobs.boxes ?? [];
    u.uHint.value = boxes.length ? axisView(travel, k).opacity : 0;
    u.uBoxes.value.forEach((v, i) => {
      const b = boxes[i];
      if (b) v.set(b.x - size.w / 2, size.h / 2 - b.y, b.w, b.h);
      else v.set(0, 0, 0, 0);
    });

    // The lock screen's ripple: Home.jsx sets knobs.wave (client px, and the time on the page's clock)
    // as the slide ends; it runs out at its speed, fading as its front nears the farthest corner.
    const wave = knobs.wave;
    const o = knobs.opening;
    u.uWave.value.w = 0;
    if (wave && o) {
      const age = (now - wave.at) / 1000 - o.delay / 1000;
      const front = Math.max(age, 0) * o.speed;
      const x = wave.x - size.w / 2;
      const y = size.h / 2 - wave.y;
      const far = Math.hypot(size.w / 2 + Math.abs(x), size.h / 2 + Math.abs(y)) * o.reach;
      if (front >= far) knobs.wave = null;
      else if (age > 0) {
        const fade = Math.min(1, Math.max(0, (front - 0.6 * far) / (0.4 * far)));
        u.uWave.value.set(x, y, front, Math.min(age / 0.12, 1) * (1 - fade * fade * (3 - 2 * fade)));
        u.uWaveForm.value.set(o.width, o.light, o.bend, Math.round(o.rings));
        hexToVec3(o.color, u.uWaveCol.value);
        u.uWaveTint.value = o.tint;
      }
    }

    // During a trip the field stops answering the pointer.
    const p = travelling(travel) ? Object.assign(away, pointer, { inside: false, moved: 0 }) : pointer;
    instance.update(dt, p, clock);
    pointer.moved = 0;
    renderer.render(scene, camera);
    onFrame?.(travel, instance.light?.() ?? null); // a variant with a light says where it is
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    document.removeEventListener("pointerout", onOut);
    window.removeEventListener("blur", onBlur);
    instance.dispose?.();
    material.dispose();
    quad.geometry.dispose();
    renderer.dispose();
  };
}

/** Frame-rate independent approach: covers `rate` of the remaining gap per second (1 - e^-rate·dt). */
export const approach = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
