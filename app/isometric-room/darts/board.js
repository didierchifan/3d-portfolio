// The dartboard on the right wall, and the regulation board that replaces it
// while you play.
//
// At the oche the baked board is covered by a vector one (drawBoard.js) drawn 1:1
// to a regulation board, so play is scored on regulation geometry. The model's
// disc is 0.276 across its radius; a regulation board is 451mm across, so one
// millimetre is 0.276 / 225.5 board units.
//
// "Board units" are the board group's local frame: centred on the bull, x to the
// right and y up as you face the board, z out of the board towards the room.

// the face's centre in the model's frame: the GLB node sits at (1.9725, 1.8357,
// 0.7437) and the face is 0.025 in front of it, towards the room (-x)
export const BOARD_POSITION = [1.9725 - 0.025, 1.8357, 0.7437];

// the face looks along -x, into the room: local +x is world +z, local +z is world -x
export const BOARD_ROTATION = [0, -Math.PI / 2, 0];

// Regulation radii in millimetres, from the WDF Playing and Tournament Rules (20th
// edition, cl. 4.01): to the outside of each wire, with the treble at 107.4 (older
// rules and the BDO had 107.0). The scoring rings are 8mm deep inside their wires.
export const MM = {
  bullseye: 6.35, // inner bull, 12.7mm across
  bull: 15.9, // outer bull, 31.8mm across
  trebleIn: 99.4,
  trebleOut: 107.4,
  doubleIn: 162,
  doubleOut: 170,
  board: 225.5, // 451mm across (±3), number ring included
};

export const UNITS_PER_MM = 0.276 / MM.board;

export const BOARD = {
  radius: MM.board * UNITS_PER_MM,
  bullseye: MM.bullseye * UNITS_PER_MM,
  bull: MM.bull * UNITS_PER_MM,
  trebleIn: MM.trebleIn * UNITS_PER_MM,
  trebleOut: MM.trebleOut * UNITS_PER_MM,
  doubleIn: MM.doubleIn * UNITS_PER_MM,
  doubleOut: MM.doubleOut * UNITS_PER_MM,
  rotation: 0, // degrees clockwise the 20 sits off vertical
};

// clockwise from the top
export const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

const DEG = Math.PI / 180;

// What a dart scores where it lands. ring is one of bullseye, bull, treble, double,
// inner and outer (the two single areas), out (the number ring: on the board, no
// score) and wall (off the board).
export function scoreAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= BOARD.bullseye) return { label: "Bull", value: 50, ring: "bullseye" };
  if (r <= BOARD.bull) return { label: "25", value: 25, ring: "bull" };
  if (r > BOARD.radius) return { label: "Miss", value: 0, ring: "wall" };
  if (r > BOARD.doubleOut) return { label: "Miss", value: 0, ring: "out" };

  const clockwise = Math.atan2(x, y) / DEG;
  const sector = Math.floor((((clockwise - BOARD.rotation + 9) % 360) + 360) % 360 / 18);
  const n = SECTORS[sector];
  if (r >= BOARD.doubleIn) return { label: `D${n}`, value: n * 2, ring: "double", sector, n };
  if (r >= BOARD.trebleIn && r <= BOARD.trebleOut)
    return { label: `T${n}`, value: n * 3, ring: "treble", sector, n };
  return { label: `${n}`, value: n, ring: r < BOARD.trebleIn ? "inner" : "outer", sector, n };
}

// The scoring area a hit lit up, as RingGeometry arguments (angles counter-clockwise
// from +x), or null when it scored nothing.
export function hitArea(hit) {
  if (hit.ring === "bullseye") return { inner: 0, outer: BOARD.bullseye };
  if (hit.ring === "bull") return { inner: BOARD.bullseye, outer: BOARD.bull };
  const radii = {
    inner: [BOARD.bull, BOARD.trebleIn],
    treble: [BOARD.trebleIn, BOARD.trebleOut],
    outer: [BOARD.trebleOut, BOARD.doubleIn],
    double: [BOARD.doubleIn, BOARD.doubleOut],
  }[hit.ring];
  if (!radii) return null;
  return { inner: radii[0], outer: radii[1], ...sectorArc(hit.sector) };
}

// A sector's arc for RingGeometry
export function sectorArc(sector) {
  const centre = 90 - (BOARD.rotation + sector * 18);
  return { thetaStart: (centre - 9) * DEG, thetaLength: 18 * DEG };
}

// Where to aim for a checkout label ("T20", "D16", "25", "Bull", "7"): the middle
// of that bed, in board units. Singles aim at the fat outer single.
export function targetOf(label) {
  if (label === "Bull") return { x: 0, y: 0, r: BOARD.bullseye };
  if (label === "25") return { x: 0, y: -(BOARD.bullseye + BOARD.bull) / 2, r: (BOARD.bull - BOARD.bullseye) / 2 };
  const kind = label[0] === "T" ? "treble" : label[0] === "D" ? "double" : "single";
  const n = Number(kind === "single" ? label : label.slice(1));
  const sector = SECTORS.indexOf(n);
  const [inner, outer] =
    kind === "treble"
      ? [BOARD.trebleIn, BOARD.trebleOut]
      : kind === "double"
        ? [BOARD.doubleIn, BOARD.doubleOut]
        : [BOARD.trebleOut, BOARD.doubleIn];
  const r = (inner + outer) / 2;
  const angle = (BOARD.rotation + sector * 18) * DEG; // clockwise from the top
  return { x: Math.sin(angle) * r, y: Math.cos(angle) * r, r: (outer - inner) / 2, kind, sector, inner, outer };
}
