// PROTOTYPE — the dive. Select an era: a hole opens under the needle, the camera falls into it and
// rides a dithered tube for `travel` ms, then the screen dissolves into the era page's color.

export const TRAVEL = {
  goToPage: { value: true, label: "go to page" },
  speed: { value: 1, options: { "1×": 1, "0.5×": 0.5, "0.25×": 0.25 }, label: "slow-mo" },
  hole: { value: 150, min: 40, max: 400, step: 1, label: "hole (px)" },
  open: { value: 550, min: 150, max: 1500, step: 10, label: "open (ms)" },
  overlap: { value: 0.55, min: 0, max: 1, step: 0.01, label: "fall starts at" },
  approach: { value: 750, min: 200, max: 2000, step: 10, label: "fall (ms)" },
  fov: { value: 900, min: 300, max: 2000, step: 10, label: "camera dist (px)" },
  dotZoom: { value: 1, min: 0, max: 1, step: 0.01, label: "dots follow cam" },
  travel: { value: 3000, min: 1000, max: 8000, step: 50, label: "travel (ms)" },
  topSpeed: { value: 7000, min: 1000, max: 30000, step: 100, label: "top speed (px/s)" },
  accel: { value: 0.25, min: 0.02, max: 1, step: 0.01, label: "accel (share)" },
  endSpeed: { value: 0.3, min: 0, max: 1, step: 0.01, label: "end speed" },
  arrive: { value: 700, min: 150, max: 2000, step: 10, label: "arrive (ms)" },
  arriveMode: { value: "fog", options: { fog: "fog", light: "light" }, label: "arrival" },
  hold: { value: 350, min: 0, max: 1500, step: 10, label: "hold (rehearse)" },
};

export const TUNNEL = {
  tubeSnap: { value: false, label: "tube cell snap" },
  depthDark: { value: 0.35, min: 0, max: 1, step: 0.01, label: "depth dark" },
  rim: { value: 0.6, min: 0, max: 1.5, step: 0.01, label: "rim" },
  rimWidth: { value: 18, min: 4, max: 80, step: 1, label: "rim width (px)" },
  rib: { value: 260, min: 40, max: 800, step: 5, label: "rib spacing (px)" },
  ribSharp: { value: 4, min: 1, max: 12, step: 0.1, label: "rib sharpness" },
  folds: { value: 6, min: 0, max: 16, step: 1, label: "folds" },
  twist: { value: 1.5, min: -10, max: 10, step: 0.1, label: "twist" },
  bend: { value: 120, min: 0, max: 400, step: 1, label: "bend (px)" },
  bendDepth: { value: 1500, min: 200, max: 6000, step: 50, label: "bend depth (px)" },
  grain: { value: 0.15, min: 0, max: 1, step: 0.01, label: "grain" },
  lamps: { value: 0.12, min: 0, max: 0.6, step: 0.01, label: "lamps" },
  lampGlow: { value: 0.9, min: 0, max: 2, step: 0.01, label: "lamp glow" },
  fog: { value: 700, min: 100, max: 8000, step: 10, label: "fog (px)" },
  near: { value: 120, min: 0, max: 600, step: 5, label: "near fade (px)" },
  wall: { value: 1, min: 0, max: 2, step: 0.01, label: "wall" },
  level: { value: -0.05, min: -0.6, max: 0.4, step: 0.01, label: "tunnel level" },
};

export const defaultsOf = (schema) => Object.fromEntries(Object.entries(schema).map(([k, c]) => [k, c.value]));

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const RETURN_MS = 450;

/** Mutable dive state; the render loop steps it and reads it every frame. */
export function createTravel() {
  return { phase: "idle", t: 0, cam: 900, holeR: 0, arrive: 0, era: null, color: "#181818", onDone: null };
}

export function startTravel(s, era, color, onDone) {
  Object.assign(s, { phase: "dive", t: 0, holeR: 0, arrive: 0, era, color, onDone, tunnelV: 0 });
}

/**
 * Advances the dive by dt seconds. Camera distance `cam` is in px from the plane (≤ 0: inside the tube).
 * With reduced motion there is no hole and no flight: the screen only dissolves into the page's color.
 */
export function stepTravel(s, k, dt, reduced = false) {
  if (s.phase === "idle") {
    s.cam = k.fov;
    s.holeR = 0;
    s.arrive = 0;
    return;
  }
  const dts = dt * k.speed;
  s.t += dts * 1000;

  if (s.phase === "hold") {
    if (s.t >= k.hold) Object.assign(s, { phase: "return", t: 0, cam: k.fov, holeR: 0 });
    return;
  }
  if (s.phase === "return") {
    s.arrive = 1 - smoothstep(0, RETURN_MS, s.t);
    if (s.t >= RETURN_MS) Object.assign(s, { phase: "idle", arrive: 0 });
    return;
  }

  const finish = () => {
    s.arrive = 1;
    const done = s.onDone;
    s.onDone = null;
    if (k.goToPage) s.phase = "arrived";
    else Object.assign(s, { phase: "hold", t: 0 });
    done?.(k.goToPage);
  };

  if (reduced) {
    s.arrive = clamp01(s.t / k.arrive);
    if (s.t >= k.arrive) finish();
    return;
  }

  // dive
  s.holeR = k.hole * easeOutCubic(clamp01(s.t / k.open));
  const fallAt = k.open * k.overlap;
  const v0 = (2 * k.fov) / (k.approach / 1000); // speed at the mouth: the fall's ease-in ends here
  if (s.t < fallAt) s.cam = k.fov;
  else if (s.t < fallAt + k.approach) {
    const u = (s.t - fallAt) / k.approach;
    s.cam = k.fov * (1 - u * u);
  } else {
    const tt = s.t - fallAt - k.approach;
    const u = tt / k.travel;
    const v = (v0 + (k.topSpeed - v0) * smoothstep(0, k.accel, u)) * (1 - (1 - k.endSpeed) * smoothstep(0.65, 1, u));
    s.cam -= v * dts;
    s.arrive = clamp01((tt - (k.travel - k.arrive)) / k.arrive) ** 2;
    if (tt >= k.travel) finish();
  }
}

export const travelling = (s) => s.phase !== "idle";

/** The axis during a trip: it rides the plane toward the camera and is gone before the mouth. */
export function axisView(s, k) {
  if (s.phase === "dive") {
    const zoom = k.fov / Math.max(s.cam, 1);
    return { zoom, opacity: 1 - smoothstep(1, 2.6, zoom) };
  }
  return { zoom: 1, opacity: s.phase === "arrived" || s.phase === "hold" ? 0 : 1 };
}

/** mulberry32: every random thing the field and the tube draw comes from the seed. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
