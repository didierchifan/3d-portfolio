// The darts game's look: every taste decision, as one plain config. The lab at
// /lab/darts edits it and saves it to look.json, which production imports, so
// saving in the lab is shipping. normalizeLook fills gaps and clamps every value
// to the range the lab's knobs allow, so a hand-edited file can't break a render.

import saved from "./look.json";

// [default, min, max] for every number; every knob in the lab reads these
export const RANGES = {
  board: {
    wire: { width: [1.1, 0, 3] }, // mm
    numbers: { size: [24, 14, 34], offset: [0, -10, 10], weight: [700, 400, 900] }, // mm, mm, css weight
  },
  hand: {
    free: [0.028, 0.012, 0.05], // sway of a free hand, board units
    steady: [0.012, 0.004, 0.03], // fully steadied
    scatter: [0.0042, 0.001, 0.01], // one standard deviation of the release
  },
  cards: {
    opacity: [0.94, 0.7, 1], // the cards over the room
    stretch: [118, 100, 125], // the score numerals' width axis, %
    radius: [12, 4, 20], // px
    history: [5, 0, 8], // finished turns listed under each score
  },
};

export const PALETTES = {
  // sampled from Winmau, Target and Unicorn boards, averaged
  classic: { black: "#1a1a1a", cream: "#ecdcb8", red: "#dc2020", green: "#12993a", wire: "#b8bcc2", numbers: "#f4f1e8", border: "#121212" },
  // a Winmau Blade 6 render: brighter beds, deeper black
  tournament: { black: "#101214", cream: "#fae3ba", red: "#fc2320", green: "#0f941c", wire: "#c9ccd1", numbers: "#ffffff", border: "#0d0e10" },
  // the site's own colours on the board
  portfolio: { black: "#181818", cream: "#f5f5f7", red: "#f97316", green: "#2f6f62", wire: "#8d939b", numbers: "#f5f5f7", border: "#101010" },
};

export const DEFAULT_LOOK = {
  seed: 1,
  board: {
    palette: "classic",
    colors: PALETTES.classic,
    wire: { width: 1.1 },
    numbers: { font: "archivo", stretch: "condensed", weight: 700, size: 24, orientation: "upright", offset: 0 },
  },
  hand: { free: 0.028, steady: 0.012, scatter: 0.0042 },
  ui: {
    accent: "#f97316", // the checkout's beds, hit flashes, a steadied reticle
    reticle: "#f5f5f7",
    players: ["#f97316", "#38bdf8"], // each player's flights
    outsOnBoard: true,
    // the scoreboard cards
    cards: { panel: "#181818", opacity: 0.94, stretch: 118, radius: 12, history: 5 },
  },
};

const clamp = ([fallback, min, max], value) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const color = (value, fallback) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback);
const oneOf = (value, options, fallback) => (options.includes(value) ? value : fallback);

export function normalizeLook(input = {}) {
  const d = DEFAULT_LOOK;
  const board = input.board ?? {};
  const palette = oneOf(board.palette, [...Object.keys(PALETTES), "custom"], d.board.palette);
  const colors = Object.fromEntries(
    Object.entries(PALETTES.classic).map(([key, fallback]) => [key, color(board.colors?.[key], (PALETTES[palette] ?? PALETTES.classic)[key] ?? fallback)])
  );
  const numbers = board.numbers ?? {};
  const hand = input.hand ?? {};
  const ui = input.ui ?? {};
  const cards = ui.cards ?? {};
  return {
    seed: Number.isFinite(input.seed) ? Math.floor(input.seed) : d.seed,
    board: {
      palette,
      colors,
      wire: { width: clamp(RANGES.board.wire.width, board.wire?.width) },
      numbers: {
        font: oneOf(numbers.font, ["archivo", "inter"], d.board.numbers.font),
        stretch: oneOf(numbers.stretch, ["condensed", "semi-condensed", "normal", "expanded"], d.board.numbers.stretch),
        weight: clamp(RANGES.board.numbers.weight, numbers.weight),
        size: clamp(RANGES.board.numbers.size, numbers.size),
        orientation: oneOf(numbers.orientation, ["upright", "radial"], d.board.numbers.orientation),
        offset: clamp(RANGES.board.numbers.offset, numbers.offset),
      },
    },
    hand: {
      free: clamp(RANGES.hand.free, hand.free),
      steady: clamp(RANGES.hand.steady, hand.steady),
      scatter: clamp(RANGES.hand.scatter, hand.scatter),
    },
    ui: {
      accent: color(ui.accent, d.ui.accent),
      reticle: color(ui.reticle, d.ui.reticle),
      players: [0, 1].map((index) => color(ui.players?.[index], d.ui.players[index])),
      outsOnBoard: typeof ui.outsOnBoard === "boolean" ? ui.outsOnBoard : d.ui.outsOnBoard,
      cards: {
        panel: color(cards.panel, d.ui.cards.panel),
        opacity: clamp(RANGES.cards.opacity, cards.opacity),
        stretch: clamp(RANGES.cards.stretch, cards.stretch),
        radius: clamp(RANGES.cards.radius, cards.radius),
        history: clamp(RANGES.cards.history, cards.history),
      },
    },
  };
}

// The shipped look. It's a module constant: production reads the saved file once.
export const LOOK = normalizeLook(saved);
export const useLook = () => LOOK;
