// How a phone's lock screen opens (Home.jsx): the slide ends, a ripple runs out through the field from
// where its thumb stopped (core.js draws it in the field's own dots), and as it reaches the name the
// letters rise to their place at the top, one by one. /controls tunes it in its Opening folder.

/** The knobs. The ripple's are read by the field every frame; the letters' as the slide ends. */
export const OPENING = {
  delay: { value: 0, min: 0, max: 800, step: 10, label: "ripple delay (ms)" },
  speed: { value: 800, min: 300, max: 2000, step: 10, label: "ripple speed (px/s)" },
  width: { value: 40, min: 12, max: 120, step: 1, label: "ripple width (px)" },
  rings: { value: 2, min: 1, max: 4, step: 1, label: "rings" },
  light: { value: 0.7, min: 0, max: 1.5, step: 0.01, label: "light" },
  bend: { value: 10, min: 0, max: 40, step: 1, label: "bend (px)" },
  reach: { value: 1, min: 0.4, max: 1.5, step: 0.05, label: "reach (× screen)" },
  color: { value: "#a8d8ff", label: "crest colour" },
  tint: { value: 0.5, min: 0, max: 1, step: 0.01, label: "crest tint" },
  order: {
    value: "ripple",
    options: { "as the ripple reaches them": "ripple", "left first": "left", "right first": "right", "middle out": "middle" },
    label: "letter order",
  },
  wait: { value: 0, min: -300, max: 400, step: 10, label: "letters wait (ms)" },
  stagger: { value: 60, min: 0, max: 200, step: 5, label: "stagger (ms)" },
  rise: { value: 700, min: 250, max: 1400, step: 10, label: "rise (ms)" },
  ease: { value: "spring", options: { spring: "spring", glide: "glide", lift: "lift" }, label: "rise ease" },
  bounce: { value: 0.2, min: 0, max: 0.35, step: 0.01, label: "spring bounce" },
};

/** The ripple's crests follow its front this many widths apart, each half as bright as the last (core.js). */
export const CREST_GAP = 2.5;

/**
 * A spring as a CSS easing, settled by the end of the transition. `bounce` 0 doesn't overshoot; 0.35
 * overshoots by about a quarter of the way. (linear() needs Safari 17.2; an older one eases plainly.)
 */
function springEase(bounce) {
  const zeta = 1 - bounce;
  const omega = 6.9 / zeta; // the envelope is down to 0.1% at the end
  const points = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    let x;
    if (zeta >= 1) x = 1 - (1 + omega * t) * Math.exp(-omega * t);
    else {
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      x = 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
    }
    points.push(i === 40 ? 1 : Math.round(x * 1000) / 1000);
  }
  return `linear(${points.join(", ")})`;
}

const EASES = {
  // on screen already, moving to its place: in-out
  glide: () => "cubic-bezier(0.645, 0.045, 0.355, 1)",
  // flung up from the start
  lift: () => "cubic-bezier(0.23, 1, 0.32, 1)",
  spring: springEase,
};

/**
 * When each mover (the dot, then the letters, as they are in the name) sets off, from the slide's end.
 * `from` is where the ripple sets off and `movers` their boxes, both in client px; `o` the knobs. The
 * ripple meets the nearest first; the order decides who follows, `stagger` apart. Returns each one's
 * start (ms), the rise's easing, and when the last has landed (ms).
 */
export function plan(from, movers, o) {
  const centres = movers.map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }));
  const dist = centres.map((c) => Math.hypot(c.x - from.x, c.y - from.y));
  // the first crest is the front
  const met = o.delay + (Math.min(...dist) / o.speed) * 1000;
  const mid = centres.length ? (Math.min(...centres.map((c) => c.x)) + Math.max(...centres.map((c) => c.x))) / 2 : 0;
  const key = {
    ripple: (i) => dist[i],
    left: (i) => centres[i].x,
    right: (i) => -centres[i].x,
    middle: (i) => Math.abs(centres[i].x - mid),
  }[o.order] ?? ((i) => dist[i]);
  const ranked = centres.map((_, i) => i).sort((a, b) => key(a) - key(b));
  const at = new Array(centres.length);
  ranked.forEach((i, rank) => (at[i] = Math.max(0, met + o.wait + rank * o.stagger)));
  const ease = (EASES[o.ease] ?? EASES.glide)(o.bounce);
  return { at, ease, done: Math.max(0, ...at) + o.rise };
}
