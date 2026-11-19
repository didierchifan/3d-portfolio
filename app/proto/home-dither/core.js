// PROTOTYPE — /proto/home-dither. Throwaway: nothing outside this folder imports it.
// The Bayer field from Codrops' "Interactive WebGL Backgrounds" demo, with the click ripples
// swapped for a pointer model that each variant supplies, and a hole + dithered tube to fall through.
import * as THREE from "three";
import { axisView, seeded, stepTravel, travelling } from "./travel";

export const SHAPES = ["square", "circle", "triangle", "diamond"];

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

// the lane along the axis
uniform float uLane;        // 0..1 how present (0 off; fades with the axis during a trip)
uniform float uLaneLevel;   // the field's level inside it
uniform float uLaneUp;      // how far the clear core reaches above the line, CSS px on the plane
uniform float uLaneDown;    // and below it (further: the year and the explanation hang there)
uniform float uLaneSoft;    // feather, CSS px
uniform float uLaneSides;   // 1 = fade out toward the sides with the axis's own mask
uniform float uLaneCalm;    // share of the pointer's effect the lane takes away
uniform float uAxisScale;   // the axis's size knob (its mask is in its own, scaled, box)
#define BOXES 2
uniform float uHint;          // 0..1 how present the clearings under the floating texts are
uniform vec4  uBoxes[BOXES];  // their boxes on screen: centre xy, half size zw (centred CSS px, y up; z 0 = none)
uniform float uHintSoft;      // their feather, CSS px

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

void main() {
  vec2 p0 = gl_FragCoord.xy - uResolution * 0.5; // centred device px
  float zoom = uF / max(uCam, 1.0);              // how much nearer the plane is than at rest
  bool tube = uHoleR > 0.0 && (uCam <= 0.0 || length(p0 / uDpr) < uHoleR * zoom);

  // dot grid: screen-sized in the tube; on the plane it can grow with the approach
  float gz = tube ? 1.0 : pow(zoom, uDotZoom);
  vec2 frag = tube ? p0 : warp(p0) / gz;

  float px = uPixelSize;
  vec2 dotId = floor(frag / px);
  vec2 dotUV = fract(frag / px);
  float cellPx = 8.0 * px;
  vec2 cellId = floor(frag / cellPx);
  // where every field is read: the dot's centre, or its 8x8 cell's centre
  vec2 s = mix((dotId + 0.5) * px, (cellId + 0.5) * cellPx, uSnap);

  float feed;
  if (tube) {
    feed = tubeFeed((uTubeSnap > 0.5 ? s : (dotId + 0.5) * px) / uDpr);
  } else {
    vec2 sScreen = s * gz;
    vec2 world = sScreen / zoom; // device px on the plane
    // the lane: read from the same (snapped) sample, so its edge dithers in the field's own cells
    float lane = 0.0;
    if (uLane > 0.0) {
      vec2 wc = world / uDpr;
      float dy = max(wc.y - uLaneUp, -wc.y - uLaneDown); // y is up: below the line is negative
      lane = 1.0 - smoothstep(0.0, max(uLaneSoft, 1e-3), dy);
      if (uLaneSides > 0.5) {
        float u = wc.x / (uResolution.x / uDpr * uAxisScale) + 0.5;
        lane *= smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
      }
      lane *= uLane;
    }
    // the hint's clearing stays on the screen (the line doesn't fly with the plane). Fields are read per
    // cell, so the box grows by half a cell: no cell that touches the text keeps its dots.
    if (uHint > 0.0) {
      float pad = mix(0.5, 4.0, uSnap) * uPixelSize / uDpr;
      for (int i = 0; i < BOXES; ++i) {
        vec4 b = uBoxes[i];
        if (b.z <= 0.0) continue;
        vec2 d = abs(sScreen / uDpr - b.xy) - b.zw;
        float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
        lane = max(lane, (1.0 - smoothstep(pad, pad + max(uHintSoft, 1e-3), sd)) * uHint);
      }
    }
    float base = fbm(world / uResolution.y + uSeedOff.xy, uTime) * 0.5 + mix(uLevel, uLaneLevel, lane);
    feed = mix(affect(base, sScreen / uDpr, frag), base, lane * uLaneCalm);
    if (uHoleR > 0.0) feed += uRim * exp(-pow((length(world / uDpr) - uHoleR) / uRimW, 2.0));
  }

  float cov = step(0.5, feed + Bayer8(frag / px) - 0.5);
  float m;
  if      (uShape == 1) m = maskCircle(dotUV, cov);
  else if (uShape == 2) m = maskTriangle(dotUV, dotId, cov);
  else if (uShape == 3) m = maskDiamond(dotUV, cov);
  else                  m = cov;

  vec3 col = mix(uBg, uInk, m);
  // arrival: the screen dissolves, dot by dot, into the destination page's color
  if (Bayer8(p0 / px) < smoothstep(0.45, 1.0, uArrive)) col = uArriveColor;
  fragColor = vec4(col, 1.0);
}
`;

/**
 * Mounts the field on `canvas`. `look`, `params`, `knobs` are mutable objects the panel writes into;
 * the loop reads them every frame, so a slider never re-renders React. `travel` is the dive state.
 */
export function createDither({ canvas, variant, look, params, knobs, travel, onFrame }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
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
    uLane: f(0), uLaneLevel: f(-1.05), uLaneUp: f(28), uLaneDown: f(28), uLaneSoft: f(90), uLaneSides: f(1), uLaneCalm: f(0.8), uAxisScale: f(1),
    uHint: f(0), uBoxes: f([new THREE.Vector4(), new THREE.Vector4()]), uHintSoft: f(64),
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

    const lane = knobs.lane;
    const scale = knobs.axis?.size ?? 1;
    const presence = axisView(travel, k).opacity;
    u.uLane.value = lane.on ? presence : 0;
    // client px, measured by the harness whenever a text's box changes
    const boxes = knobs.boxes ?? [];
    u.uHint.value = lane.hint && boxes.length ? presence : 0;
    u.uBoxes.value.forEach((v, i) => {
      const b = boxes[i];
      if (b) v.set(b.x - size.w / 2, size.h / 2 - b.y, b.w, b.h);
      else v.set(0, 0, 0, 0);
    });
    u.uHintSoft.value = lane.hintFeather;
    u.uLaneLevel.value = lane.level;
    // the height knob is a floor; the core always covers what the axis measured it shows
    const fit = knobs.laneFit ?? { above: 0, below: 0 };
    u.uLaneUp.value = Math.max(lane.height / 2, fit.above) * scale;
    u.uLaneDown.value = Math.max(lane.height / 2, fit.below) * scale;
    u.uLaneSoft.value = lane.feather * scale;
    u.uLaneSides.value = lane.sides ? 1 : 0;
    u.uLaneCalm.value = lane.calm;
    u.uAxisScale.value = scale;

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
