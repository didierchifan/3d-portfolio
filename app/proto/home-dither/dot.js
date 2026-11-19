// PROTOTYPE — the name's square, left to its own devices. A port of punctoranj's logo dot
// (src/motion/dot.ts, the logo top left): between short rests it hops, skips along, rocks on a
// corner, tumbles, flips, stretches up for a look, and now and then leaps clean over the name to
// the yard on the other side, and later back. Every move and every pause is drawn at random.
//
// What changed from the logo: a word stands where the circle was. The dot lives in a yard on each
// side of it (home is the left yard's outer corner), it wanders toward the word more than away
// (`pull`), and the nearer it gets the keener it is to leap (`leap`). Moves, timings, gravity,
// squash and stretch are the logo's, in its units: the dot is 6 across, one unit is `u` px.

/** The dot is 6 units square; one tumble lays it on its next face, one size along. */
const SIZE = 6;
const HALF = SIZE / 2;
const STEP = SIZE;
/** Gravity, in units per ms². A 20-unit hop spends about half a second in the air. */
const G = 0.0007;
/** Spacing of the keyframes sampled along arcs and flights, in ms. */
const SAMPLE = 16;
/** How tall and thin the dot gets leaving the ground and coming back to it. */
const STRETCH = 0.14;
/** Faces the dot may tumble in from its yard's outer corner before the gap to the word. */
export const YARD_STEPS = 3;

const OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const IN = "cubic-bezier(0.55, 0, 1, 0.45)";
const IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";
/** Overshoots a little before it settles. */
const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";

const easeIn = (u) => u * u;
const easeOut = (u) => 1 - (1 - u) * (1 - u);
const easeInOut = (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u));

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const chance = (odds) => Math.random() < odds;
const pickOne = (options) => options[Math.floor(Math.random() * options.length)];
const opposite = (dir) => (dir === 1 ? -1 : 1);

export const DOT = {
  pull: { value: 0.7, min: 0.5, max: 0.95, step: 0.01, label: "pull to word" },
  leap: { value: 2.5, min: 0, max: 8, step: 0.1, label: "leap urge" },
  rest: { value: 1, min: 0.3, max: 3, step: 0.05, label: "rests (×)" },
};

/**
 * Where the dot is against its home: x and y move it (in units, y up is negative), r turns it,
 * sx and sy squash and stretch it in screen axes about its bottom edge.
 */
const ROUND = { sx: 1, sy: 1 };
const n3 = (value) => Math.round(value * 1000) / 1000;

// Scale before rotate, so a squash stays flat to the ground whichever face it landed on. The y shift
// keeps the bottom edge on the ground as it squashes (the element turns and scales about its centre).
const transformOf = ({ x, y, r, sx, sy }, u) =>
  `translate(${n3(x * u)}px, ${n3((y + (1 - sy) * HALF) * u)}px) scale(${n3(sx)}, ${n3(sy)}) rotate(${n3(r)}deg)`;

/** One move, written pose by pose against a clock, then played as a single animation. */
class Track {
  constructor(start) {
    this.pose = start;
    this.now = 0;
    this.keys = [{ at: 0, pose: start, easing: "linear" }];
  }

  /** Moves to `change` over `ms`, eased by `easing`. An empty change holds still. */
  to(ms, change, easing = "linear") {
    this.keys[this.keys.length - 1].easing = easing; // a keyframe's easing runs to the next one
    this.now += ms;
    this.pose = { ...this.pose, ...change };
    this.keys.push({ at: this.now, pose: this.pose, easing: "linear" });
    return this;
  }

  play(el, u) {
    const total = this.now;
    return el.animate(
      this.keys.map(({ at, pose, easing }) => ({ offset: at / total, easing, transform: transformOf(pose, u) })),
      { duration: total },
    );
  }
}

/** Samples `at(t)` along `ms`, for motion one curve can't describe: arcs and flights. */
const sample = (t, ms, at) => {
  const count = Math.max(3, Math.round(ms / SAMPLE));
  for (let i = 1; i <= count; i++) t.to(ms / count, at(i / count));
};

/** Gets low before a jump. */
const crouch = (t, depth, ms = 120) => t.to(ms, { sx: 1 + depth, sy: 1 - depth }, OUT);

/** Flattens on impact, springs back a little past round, settles. */
const land = (t, hit) =>
  t
    .to(50, { sx: 1 + hit, sy: 1 - hit }, OUT)
    .to(130, { sx: 1 - hit * 0.35, sy: 1 + hit * 0.35 }, IN_OUT)
    .to(170, ROUND, IN_OUT);

/**
 * A flight `dx` along, peaking `height` up: steady across, parabolic up and down. Tall and thin
 * leaving the ground and meeting it again, round at the top. `spin` turns it over in the air, a
 * multiple of 90 so it lands flat.
 */
const fly = (t, dx, height, spin = 0) => {
  const { x, r } = t.pose;
  const airtime = 2 * Math.sqrt((2 * height) / G);
  sample(t, airtime, (p) => {
    const stretch = STRETCH * Math.abs(1 - 2 * p);
    return { x: x + dx * p, y: -4 * height * p * (1 - p), r: r + spin * easeInOut(p), sx: 1 - stretch * 0.6, sy: 1 + stretch };
  });
};

/** Turning the dot about its leading bottom corner, `dir` 1 rightward, -1 leftward. */
const around = (base, dir) => (degrees) => {
  const a = (dir * degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const vx = -dir * HALF; // from the corner to the centre, turned along with the dot
  const vy = -HALF;
  return { x: base.x + dir * HALF + vx * cos - vy * sin, y: HALF + vx * sin + vy * cos, r: base.r + dir * degrees, ...ROUND };
};

/**
 * Which yard the dot is in (1 left, home; -1 right) and how many faces it has come in from the
 * yard's outer corner toward the word. `side` is also the word's direction.
 */
const HOME = { side: 1, steps: 0 };

export function dotLife(el, { measure, knobs }) {
  if (typeof el.animate !== "function") return { hold: () => {}, stop: () => {}, relayout: () => {} };

  // `measure()` → { u: px per unit, far: the right yard's outer corner, in units from home }
  let geo = measure();
  const startOf = (side) => (side === 1 ? 0 : geo.far);
  const xOf = ({ side, steps }) => startOf(side) + side * steps * STEP;
  const restAt = (where) => ({ x: xOf(where), y: 0, r: 0, ...ROUND });

  /** Now and then a step toward or away from the word, staying in the yard; toward is likelier. */
  const drift = (where, odds) => {
    if (!chance(odds)) return 0;
    const toward = where.steps < YARD_STEPS;
    const away = where.steps > 0;
    if (toward && away) return chance(knobs.pull) ? 1 : -1;
    return toward ? 1 : away ? -1 : 0;
  };

  const MOVES = [
    {
      name: "hop",
      weight: () => 3,
      play(t, where) {
        const d = drift(where, 0.4);
        crouch(t, 0.2);
        fly(t, where.side * d * STEP, rand(10, 26));
        land(t, 0.2);
        return { ...where, steps: where.steps + d };
      },
    },
    {
      // Two or three little hops, squashing between them without stopping.
      name: "skip",
      weight: () => 2,
      play(t, where) {
        let at = where;
        const hops = chance(0.3) ? 3 : 2;
        crouch(t, 0.16);
        for (let i = 0; i < hops; i++) {
          const d = drift(at, 0.5);
          fly(t, at.side * d * STEP, rand(5, 11));
          at = { ...at, steps: at.steps + d };
          if (i < hops - 1) t.to(60, { sx: 1.18, sy: 0.82 }, OUT);
        }
        land(t, 0.16);
        return at;
      },
    },
    {
      // Leans onto a corner, teeters, thinks better of it and drops back.
      name: "rock",
      weight: () => 2,
      play(t, where) {
        const lean = around(t.pose, pickOne([1, -1]));
        const degrees = rand(10, 22);
        sample(t, 220, (p) => lean(degrees * easeOut(p)));
        t.to(rand(60, 220), {});
        sample(t, 170, (p) => lean(degrees * (1 - easeIn(p))));
        land(t, 0.08);
        return where;
      },
    },
    {
      // Rolls over its corners toward the word, or back toward its corner, one face at a time.
      name: "tumble",
      weight: () => 3,
      play(t, where) {
        const room = YARD_STEPS - where.steps;
        const toward = where.steps === 0 || (room > 0 && chance(knobs.pull));
        const dir = toward ? where.side : opposite(where.side);
        const steps = randInt(1, toward ? room : where.steps);
        // Rocks back a touch first, as if pushing off.
        const back = around(t.pose, opposite(dir));
        sample(t, 140, (p) => back(6 * easeOut(p)));
        sample(t, 110, (p) => back(6 * (1 - easeIn(p))));
        for (let i = 0; i < steps; i++) {
          const roll = around(t.pose, dir);
          // Slow up over the corner, quick down onto the next face.
          sample(t, 280, (p) => roll(90 * easeIn(p)));
          if (i < steps - 1) t.to(50, { sx: 1.1, sy: 0.9 }, OUT).to(90, ROUND, IN_OUT);
          else land(t, 0.1);
        }
        return { ...where, steps: where.steps + (toward ? steps : -steps) };
      },
    },
    {
      name: "flip",
      weight: () => 1.4,
      play(t, where) {
        const d = drift(where, 0.5);
        const dx = where.side * d * STEP;
        const turn = dx > 0 ? 1 : dx < 0 ? -1 : pickOne([1, -1]); // turns over the way it travels
        crouch(t, 0.28, 150);
        fly(t, dx, rand(28, 38), turn * 180);
        land(t, 0.26);
        return { ...where, steps: where.steps + d };
      },
    },
    {
      // Stretches up tall for a look around, then drops back down.
      name: "peek",
      weight: () => 1.2,
      play(t, where) {
        crouch(t, 0.12, 110);
        t.to(260, { sx: 0.8, sy: 1.5 }, SPRING);
        t.to(rand(450, 1000), {});
        t.to(140, { sx: 1.2, sy: 0.8 }, IN);
        t.to(140, { sx: 0.95, sy: 1.05 }, IN_OUT).to(150, ROUND, IN_OUT);
        return where;
      },
    },
    {
      // Clean over the word to the other yard's outer corner. The logo's odds (rare from home, the
      // pull back growing with every move spent across), plus the urge as it nears the word.
      name: "leap",
      weight: (where, away) => (where.side === 1 ? 0.5 : 0.6 + away * 0.9) + knobs.leap * (where.steps / YARD_STEPS),
      play(t, where) {
        const to = { side: opposite(where.side), steps: 0 };
        const dx = xOf(to) - xOf(where);
        crouch(t, 0.3, 200);
        fly(t, dx, rand(44, 52), chance(0.5) ? Math.sign(dx) * 180 : 0);
        land(t, 0.3);
        return to;
      },
    },
  ];

  /** A weighted draw, never the same move twice running. */
  const pick = (where, away, last) => {
    const options = MOVES.filter((m) => m.name !== last).map((move) => ({ move, weight: Math.max(0, move.weight(where, away)) }));
    let roll = Math.random() * options.reduce((sum, { weight }) => sum + weight, 0);
    for (const { move, weight } of options) {
      roll -= weight;
      if (roll < 0) return move;
    }
    return options[0].move;
  };

  /** Mostly short breathers, sometimes a longer sit. */
  const restFor = () => (chance(0.15) ? rand(2600, 4200) : rand(600, 2000)) * knobs.rest;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let alive = true;
  let held = false;
  let timer = 0;
  let current = null;
  let where = HOME;
  let away = 0;
  let last = "";

  const free = () => alive && !held && !document.hidden && !reduced.matches;
  const rest = () => (el.style.transform = transformOf(restAt(where), geo.u));

  const schedule = (ms) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = 0;
      next();
    }, ms);
  };

  const next = () => {
    if (!free()) return;
    geo = measure();
    const from = where;
    const move = pick(from, away, last);
    const track = new Track(restAt(from));
    where = move.play(track, from);
    away = where.side === HOME.side ? 0 : where.side === from.side ? away + 1 : 0;
    last = move.name;
    rest(); // the resting pose goes underneath first, so the dot stays put when the move ends
    const animation = track.play(el, geo.u);
    current = animation;
    animation.onfinish = () => {
      if (current !== animation) return;
      current = null;
      schedule(restFor());
    };
  };

  // Starts the next move after a beat, unless one is already playing or due.
  const wake = () => {
    if (!timer && !current && free()) schedule(rand(400, 1000));
  };

  // With reduced motion switched on mid-move, the dot goes straight home.
  const onMotionPreference = () => {
    if (!reduced.matches) return wake();
    window.clearTimeout(timer);
    timer = 0;
    current?.cancel();
    current = null;
    where = HOME;
    away = 0;
    rest();
  };

  document.addEventListener("visibilitychange", wake);
  reduced.addEventListener("change", onMotionPreference);
  rest();
  wake();

  return {
    /** While held, the dot finishes what it is doing and then keeps still. */
    hold(on) {
      held = on;
      wake();
    },
    /** The word changed size (a font arrived, the window resized): rest where the yard now is. */
    relayout() {
      geo = measure();
      if (!current) rest();
    },
    stop() {
      alive = false;
      window.clearTimeout(timer);
      current?.cancel();
      current = null;
      document.removeEventListener("visibilitychange", wake);
      reduced.removeEventListener("change", onMotionPreference);
      el.style.transform = "";
    },
  };
}
