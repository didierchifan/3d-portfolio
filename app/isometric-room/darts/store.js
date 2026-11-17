import { create } from "zustand";
import { DARTS_PER_TURN, newGame, nextTurn, throwDart } from "./x01";

// The darts game's state, shared by the game in the canvas and the HUD over it,
// which live in separate React roots.

const BEST_KEY = "darts-best-x01"; // solo: the fewest darts to finish, per variant
const MUTED_KEY = "darts-muted";
const SETUP_KEY = "darts-setup";

const read = (key) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
};
const readJson = (key, fallback) => {
  try {
    return JSON.parse(read(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const DEFAULT_SETUP = { players: 2, variant: 301, names: ["", ""] };
export const playerName = (setup, index) => setup.names[index]?.trim() || `Player ${index + 1}`;

// What the caller says when a turn's darts are in.
function callTurn(game) {
  const { turn } = game;
  const player = game.players[game.current];
  const scored = turn.from - player.remaining;
  if (turn.end === "checkout")
    return { title: "Game shot", sub: `${player.name} checks out ${turn.from}`, tone: "win" };
  if (turn.end === "bust") return { title: "Bust", sub: `Back to ${turn.from}`, tone: "bust" };
  const numbers = turn.hits.map((hit) => hit.n).sort((a, b) => a - b).join();
  const singles = turn.hits.every((hit) => hit.ring === "inner" || hit.ring === "outer");
  const [first] = turn.hits;
  const sameBed =
    turn.hits.length === 3 && first.value > 0 && turn.hits.every((hit) => hit.label === first.label && hit.ring === first.ring);
  if (scored === 180) return { title: "180", sub: "One hundred and eighty!", tone: "max" };
  if (sameBed) return { title: `${scored}`, sub: "Three in a bed" };
  if (scored === 26 && singles && numbers === "1,5,20") return { title: "26", sub: "Bed and breakfast" };
  if (scored === 45) return { title: "45", sub: "Bag o’ nuts" };
  if (scored === 140) return { title: "140", sub: "Ton-forty" };
  if (scored >= 100) return { title: `${scored}`, sub: "Ton" };
  if (scored === 0) return { title: "0", sub: "No score" };
  return { title: `${scored}`, sub: `${player.remaining} to go` };
}

export const useDarts = create((set, get) => ({
  active: false,
  // idle | setup | aim | flight | turnover (the turn's callout) | over
  phase: "idle",
  setup: DEFAULT_SETUP,
  game: null,
  callout: null,
  best: {},
  newBest: false,
  muted: false,
  thrown: 0, // darts thrown this visit; the hint goes after the first
  gameId: 0, // bumps on every new game, so the board clears its darts

  enter: () =>
    set({
      active: true,
      phase: "setup",
      game: null,
      callout: null,
      setup: { ...DEFAULT_SETUP, ...readJson(SETUP_KEY, {}) },
      best: readJson(BEST_KEY, {}),
      muted: read(MUTED_KEY) === "1",
    }),

  exit: () => set({ active: false, phase: "idle", game: null, callout: null }),

  // back to the setup card, with the board cleared
  openSetup: () => set((state) => ({ phase: "setup", game: null, callout: null, gameId: state.gameId + 1 })),

  start: (setup) => {
    const names = Array.from({ length: setup.players }, (_, index) => playerName(setup, index));
    write(SETUP_KEY, JSON.stringify(setup));
    set((state) => ({
      setup,
      game: newGame({ variant: setup.variant, names }),
      phase: "aim",
      callout: null,
      newBest: false,
      gameId: state.gameId + 1,
    }));
  },

  rematch: () => get().start(get().setup),

  setPhase: (phase) => set({ phase }),

  toggleMuted: () =>
    set((state) => {
      write(MUTED_KEY, state.muted ? "0" : "1");
      return { muted: !state.muted };
    }),

  // A dart has landed. Returns how the turn ended, if it did.
  recordHit: (hit) => {
    const { game, thrown, gameId } = get();
    const next = throwDart(game, hit);
    const end = next.turn.end;
    set({
      game: next,
      thrown: thrown + 1,
      phase: end ? "turnover" : "aim",
      callout: end ? { id: `${gameId}-${thrown}`, ...callTurn(next) } : null,
    });
    return end;
  },

  // after the turn's callout: the next player steps up, or the game is over
  endTurn: () => {
    const { game, setup, best } = get();
    if (game.winner === null) {
      set({ game: nextTurn(game), phase: "aim", callout: null });
      return;
    }
    // solo games keep a record: the fewest darts to finish each variant
    let newBest = false;
    let records = best;
    if (setup.players === 1) {
      const darts = game.players[0].darts;
      newBest = !best[setup.variant] || darts < best[setup.variant];
      if (newBest) {
        records = { ...best, [setup.variant]: darts };
        write(BEST_KEY, JSON.stringify(records));
      }
    }
    set({ phase: "over", callout: null, newBest, best: records });
  },
}));

export { DARTS_PER_TURN };
