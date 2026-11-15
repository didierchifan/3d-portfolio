/**
 * PingPong+6 as a simulation: who plays, where the ball goes, and when each paddle meets it. Pure: no
 * three.js, no React. Meters and seconds, in the table model's own frame (public/pingpong/ping-pong-6.glb):
 * a regular hexagon 3 m across its corners, flat edges facing -z and +z, the playing surface at 0.77 m.
 *
 * A shot is ballistic: it leaves a paddle, clears every net it crosses, bounces once inside the
 * receiver's triangle, and is met by the receiver's paddle just past their edge.
 */

export const G = 9.81;
export const TABLE_Y = 0.77;
export const NET_TOP = 0.9225;
export const BALL_R = 0.024;
export const CIRCUM = 1.5;
export const APOTHEM = (CIRCUM * Math.sqrt(3)) / 2;

/** A ball crossing a net, or passing over the center post, is at least this high. */
const CLEAR = NET_TOP + BALL_R + 0.025;
const POST_R = 0.1;
/** What a bounce keeps: of the vertical speed, and of the horizontal. */
const RESTITUTION = 0.86;
const SKID = 0.93;
const TAN_HALF = Math.tan(Math.PI / 6);
/** How long a ball takes to disappear when its rally is called off. */
export const DROP = 0.35;

/**
 * The six places at the table, clockwise from the top edge as the plan is drawn (-z up). `n` is the
 * edge's outward normal, `t` runs along the edge.
 */
export const SEATS = Array.from({ length: 6 }, (_, k) => {
  const a = (k * Math.PI) / 3;
  return { k, nx: Math.sin(a), nz: -Math.cos(a), tx: Math.cos(a), tz: Math.sin(a) };
});

/**
 * The ways to play, as the project draws them: two to six players with one ball, then four players with
 * two balls and six with three. Several balls each keep to a lane between two opposite players, the
 * first of whom serves.
 */
export const MODES = [
  { id: "2", players: 2, balls: 1, seats: [0, 3], serve: [3], tempo: 5.4 },
  { id: "3", players: 3, balls: 1, seats: [5, 1, 3], serve: [3], tempo: 5.2 },
  { id: "4", players: 4, balls: 1, seats: [5, 1, 2, 4], serve: [4], tempo: 5.0 },
  { id: "5", players: 5, balls: 1, seats: [5, 1, 2, 3, 4], serve: [3], tempo: 5.0 },
  { id: "6", players: 6, balls: 1, seats: [0, 1, 2, 3, 4, 5], serve: [3], tempo: 5.0 },
  { id: "4x2", players: 4, balls: 2, seats: [5, 1, 2, 4], lanes: [[5, 2], [4, 1]], tempo: 4.6 },
  { id: "6x3", players: 6, balls: 3, seats: [0, 1, 2, 3, 4, 5], lanes: [[3, 0], [4, 1], [2, 5]], tempo: 4.4 },
].map((m) => ({ ...m, serve: m.serve ?? m.lanes.map((lane) => lane[0]) }));

export const modeLabel = (m) => `${m.players} players${m.balls > 1 ? `, ${m.balls} balls` : ""}`;

/** A small seeded random, so a reload plays a different game but a session stays reproducible. */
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

const seatAt = (x, z) => (((Math.round(Math.atan2(x, -z) / (Math.PI / 3)) % 6) + 6) % 6);

function inTriangle(k, x, z) {
  const s = SEATS[k];
  const depth = x * s.nx + z * s.nz;
  const side = x * s.tx + z * s.tz;
  return depth >= 0 && depth <= APOTHEM && Math.abs(side) <= depth * TAN_HALF + 1e-9;
}

const onTable = (x, z) => {
  const s = SEATS[seatAt(x, z)];
  return x * s.nx + z * s.nz <= APOTHEM;
};

/** Where a shot's ball is at time `t`. */
export function positionAt(shot, t, out) {
  const before = t < shot.tb;
  const p = before ? shot.p0 : shot.pb;
  const v = before ? shot.v0 : shot.v1;
  const dt = t - (before ? shot.t0 : shot.tb);
  out[0] = p[0] + v[0] * dt;
  out[1] = p[1] + v[1] * dt - 0.5 * G * dt * dt;
  out[2] = p[2] + v[2] * dt;
  return out;
}

export function velocityAt(shot, t, out = [0, 0, 0]) {
  const before = t < shot.tb;
  const v = before ? shot.v0 : shot.v1;
  out[0] = v[0];
  out[1] = v[1] - G * (t - (before ? shot.t0 : shot.tb));
  out[2] = v[2];
  return out;
}

/** True when a flight from `p0` along (dx, dz) clears every net and the post on its way. */
function clears(p0, dx, dz, dist, vh, vy) {
  const steps = Math.max(8, Math.ceil(dist / 0.025));
  let prevSeat = -1;
  let prevY = 0;
  for (let i = 0; i <= steps; i++) {
    const d = (dist * i) / steps;
    const x = p0[0] + dx * d;
    const z = p0[2] + dz * d;
    const t = d / vh;
    const y = p0[1] + vy * t - 0.5 * G * t * t;
    if (Math.hypot(x, z) < POST_R + BALL_R && y < CLEAR) return false;
    const seat = onTable(x, z) ? seatAt(x, z) : -1;
    if (seat >= 0 && prevSeat >= 0 && seat !== prevSeat && Math.min(y, prevY) < CLEAR) return false;
    prevSeat = seat;
    prevY = y;
  }
  return true;
}

/**
 * A shot from the paddle at `from` (the ball at `p0` at time `t0`) to the player at `to`. It aims at a
 * point on the receiver's edge, bounces some way before it, and is met beyond it.
 */
export function planShot(from, to, p0, t0, tempo, rng) {
  const s = SEATS[to];
  let aim = null;
  let fallback = null;
  for (let attempt = 0; attempt < 24 && !aim; attempt++) {
    const spread = attempt < 12 ? 0.5 : 0.25;
    const w = (rng() * 2 - 1) * spread * (CIRCUM / 2);
    const ex = s.nx * APOTHEM + s.tx * w;
    const ez = s.nz * APOTHEM + s.tz * w;
    let dx = ex - p0[0];
    let dz = ez - p0[2];
    const len = Math.hypot(dx, dz);
    dx /= len;
    dz /= len;
    const facing = dx * s.nx + dz * s.nz;
    // How far the line runs inside the receiver's triangle before it leaves over the edge.
    let inside = 0;
    for (let d = 0.02; d < len; d += 0.02) {
      if (!inTriangle(to, ex - dx * d, ez - dz * d)) break;
      inside = d;
    }
    const candidate = { ex, ez, dx, dz, len, facing, inside };
    if (!fallback || facing * inside > fallback.facing * fallback.inside) fallback = candidate;
    if (facing >= (attempt < 12 ? 0.4 : 0.25) && inside >= (attempt < 12 ? 0.35 : 0.25)) aim = candidate;
  }
  // `clean` is false when no line reaches the receiver well, as from a corner to the next player along.
  const clean = !!aim;
  aim ??= fallback;
  const { ex, ez, dx, dz, len, facing, inside } = aim;

  // The bounce: well inside the triangle, short of the edge.
  const back = Math.max(0.1, Math.min(inside - 0.12, inside * (0.3 + 0.4 * rng())));
  const pb = [ex - dx * back, TABLE_Y + BALL_R, ez - dz * back];
  const d1 = len - back;

  // Out of the paddle: as fast as the tempo allows while still clearing the nets; slower means a higher lob.
  let vh = tempo * (0.9 + 0.2 * rng());
  let t1 = 0;
  let vy = 0;
  for (let i = 0; i < 24; i++) {
    t1 = d1 / vh;
    vy = (pb[1] - p0[1] + 0.5 * G * t1 * t1) / t1;
    if (clears(p0, dx, dz, d1, vh, vy)) break;
    vh *= 0.93;
  }

  const v1 = [vh * SKID * dx, -RESTITUTION * (vy - G * t1), vh * SKID * dz];
  const hs = vh * SKID;
  const depth = pb[0] * s.nx + pb[2] * s.nz;
  // Met beyond the edge, between a hand and a forearm above the table: as close as the ball allows to
  // a reach picked at random.
  const low = TABLE_Y + 0.1;
  const high = TABLE_Y + 0.38;
  const reach = 0.08 + 0.22 * rng();
  let t2 = -1;
  let miss = Infinity;
  let last = 0;
  for (let out = 0; out <= 0.46; out += 0.02) {
    const t = (APOTHEM + out - depth) / Math.max(facing, 0.15) / hs;
    const y = pb[1] + v1[1] * t - 0.5 * G * t * t;
    last = t;
    if (y >= low && y <= high && Math.abs(out - reach) < miss) {
      miss = Math.abs(out - reach);
      t2 = t;
    }
  }
  if (t2 < 0) {
    // Still rising at full reach: met there. Already falling short of the edge: met over the table.
    const atReach = pb[1] + v1[1] * last - 0.5 * G * last * last;
    t2 = atReach > high ? last : (v1[1] + Math.sqrt(Math.max(0, v1[1] * v1[1] - 2 * G * (low - pb[1])))) / G;
  }

  const shot = {
    clean,
    from,
    to,
    toss: false,
    t0,
    p0: [p0[0], p0[1], p0[2]],
    v0: [vh * dx, vy, vh * dz],
    tb: t0 + t1,
    pb,
    v1,
    th: t0 + t1 + t2,
    ph: [0, 0, 0],
  };
  positionAt(shot, shot.th, shot.ph);
  return shot;
}

/** A serve: the ball goes up from beside the server's paddle and is struck on its way down. */
export function planToss(seat, t0) {
  const s = SEATS[seat];
  const r = APOTHEM + 0.22;
  const p0 = [s.nx * r, TABLE_Y + 0.1, s.nz * r];
  const vy = 2.1;
  const strike = TABLE_Y + 0.17;
  const t = (vy + Math.sqrt(vy * vy - 2 * G * (strike - p0[1]))) / G;
  return { from: seat, to: seat, toss: true, t0, p0, v0: [0, vy, 0], tb: Infinity, pb: null, v1: null, th: t0 + t, ph: [p0[0], strike, p0[2]] };
}

/**
 * The game. `update(now)` advances it to `now` and returns what happened since the last call: serves,
 * bounces, hits and new shots, for the scene to draw and sound.
 */
export class Game {
  constructor(rng) {
    this.rng = rng;
    this.mode = null;
    this.balls = [];
    this.queue = [];
    this.events = [];
    this.hits = 0;
    this.nextId = 1;
  }

  /** Calls off the rallies in play and serves the new mode's balls after `delay`, a lane at a time. */
  start(mode, now, delay = 0.6) {
    this.mode = mode;
    this.stop(now);
    this.hits = 0;
    this.queue = mode.serve.map((seat, i) => ({ at: now + delay + i * 0.45, seat, lane: mode.lanes?.[i] ?? null }));
  }

  stop(now) {
    for (const b of this.balls) b.dying ??= now;
    this.queue = [];
  }

  /** The receivers to try, most likely first. */
  targets(ball, from, prev) {
    if (ball.lane) return [ball.lane[0] === from ? ball.lane[1] : ball.lane[0]];
    const seats = this.mode.seats.filter((s) => s !== from);
    // With three or more players, the ball rarely goes straight back to whoever sent it.
    const weighted = seats.map((s) => ({ s, w: (s === prev && seats.length > 1 ? 0.35 : 1) * (0.2 + this.rng()) }));
    return weighted.sort((a, b) => b.w - a.w).map((c) => c.s);
  }

  plan(ball, shot) {
    const from = shot.to;
    let best = null;
    for (const to of this.targets(ball, from, shot.toss ? -1 : shot.from)) {
      const next = planShot(from, to, shot.ph, shot.th, this.mode.tempo, this.rng);
      if (next.clean) return next;
      best ??= next;
    }
    return best;
  }

  serve(q) {
    const toss = planToss(q.seat, q.at);
    const ball = { id: this.nextId++, lane: q.lane, shot: toss, next: null, bounced: false, born: q.at, dying: null };
    ball.next = this.plan(ball, toss);
    this.balls.push(ball);
    this.events.push({ type: "serve", ball });
  }

  update(now) {
    const ev = this.events;
    ev.length = 0;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (now < this.queue[i].at) continue;
      this.serve(this.queue[i]);
      this.queue.splice(i, 1);
    }
    for (const b of this.balls) {
      if (b.dying != null) continue;
      for (let guard = 0; guard < 6 && now >= b.shot.th; guard++) {
        const s = b.shot;
        if (!s.toss && !b.bounced) ev.push({ type: "bounce", ball: b, p: s.pb, v: velocityAt(s, s.tb) });
        const vin = velocityAt(s, s.th);
        b.shot = b.next;
        b.bounced = false;
        b.next = this.plan(b, b.shot);
        this.hits += 1;
        ev.push({ type: "hit", ball: b, seat: s.to, t: s.th, p: s.ph, vin, vout: b.shot.v0 });
        ev.push({ type: "shot", ball: b, shot: b.shot });
      }
      if (!b.bounced && !b.shot.toss && now >= b.shot.tb) {
        b.bounced = true;
        ev.push({ type: "bounce", ball: b, p: b.shot.pb, v: velocityAt(b.shot, b.shot.tb) });
      }
    }
    this.balls = this.balls.filter((b) => b.dying == null || now - b.dying < DROP);
    return ev;
  }

  /** The next ball the paddle at `seat` has to meet: when, where, and how it comes and goes. */
  contactFor(seat) {
    let best = null;
    for (const b of this.balls) {
      if (b.dying != null || b.shot.to !== seat) continue;
      if (!best || b.shot.th < best.t) best = { t: b.shot.th, p: b.shot.ph, vin: velocityAt(b.shot, b.shot.th), vout: b.next.v0 };
    }
    return best;
  }
}
