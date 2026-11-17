// Sample games for the lab: a seed plays a plausible game partway, so every new
// variation shows the scoreboard in a different, realistic state.

import { checkout } from "../checkout";
import { newGame, nextTurn, throwDart } from "../x01";
import { mulberry32 } from "./random";

export function hitOf(label) {
  if (label === "Bull") return { label, value: 50, ring: "bullseye" };
  if (label === "25") return { label, value: 25, ring: "bull" };
  if (label === "Miss") return { label, value: 0, ring: "out" };
  const kind = label[0];
  const n = Number(kind === "T" || kind === "D" ? label.slice(1) : label);
  if (kind === "T") return { label, value: n * 3, ring: "treble", n };
  if (kind === "D") return { label, value: n * 2, ring: "double", n };
  return { label, value: n, ring: "outer", n };
}

// a club player's spread around T20 and T19, and at a double when on a finish
function throwFrom(random, remaining, dartsLeft) {
  const out = checkout(remaining, dartsLeft);
  const aim = out ? out[0] : random() < 0.75 ? "T20" : "T19";
  const roll = random();
  if (roll < 0.32) return aim;
  const n = aim === "Bull" || aim === "25" ? 20 : Number(aim.replace(/^[TD]/, ""));
  const neighbours = { 20: [5, 1], 19: [7, 3], 16: [8, 7], 8: [11, 16] }[n] ?? [n, n];
  if (roll < 0.72) return `${n}`;
  if (roll < 0.94) return `${neighbours[Math.floor(random() * 2)]}`;
  return random() < 0.5 ? "Miss" : `T${neighbours[0]}`;
}

export function sampleState(seed, { screen = "playing", players = 2, variant } = {}) {
  const random = mulberry32(seed);
  const pick = variant ?? [101, 301, 501][Math.floor(random() * 3)];
  const names = players === 2 ? ["Player 1", "Player 2"] : ["Player 1"];
  const base = {
    setup: { players, variant: pick, names },
    best: { 101: 9, 301: 21, 501: 30 },
    newBest: false,
    muted: false,
    thrown: 12,
  };
  if (screen === "setup") return { ...base, phase: "setup", game: null, callout: null };

  let game = newGame({ variant: pick, names });
  // play whole turns until someone is close to a finish, then part of a turn
  const target = Math.floor(random() * Math.min(pick - 20, 150)) + 20;
  // (a sample that isn't the game-over screen never lets anyone check out)
  const step = () => {
    const player = game.players[game.current];
    const next = throwDart(game, hitOf(throwFrom(random, player.remaining, 3 - game.turn.hits.length)));
    if (next.winner !== null && screen !== "over") return false;
    game = next.turn.end && next.winner === null ? nextTurn(next) : next;
    return next.winner === null;
  };
  for (let guard = 0; guard < 60; guard++) {
    const player = game.players[game.current];
    if (player.remaining <= target && game.turn.hits.length === 0) break;
    if (!step()) break;
  }
  const inTurn = Math.floor(random() * 3);
  for (let i = 0; i < inTurn && game.winner === null; i++) if (!step() || game.turn.hits.length === 0) break;

  if (screen === "over") {
    // finish it: the player up checks out on the double their route ends with
    while (game.winner === null) {
      if (game.turn.end) game = nextTurn(game);
      const player = game.players[game.current];
      const out = checkout(player.remaining, 3 - game.turn.hits.length);
      game = throwDart(game, hitOf(out ? out[0] : throwFrom(random, player.remaining, 3)));
    }
    return { ...base, phase: "over", game, callout: null, newBest: random() < 0.5 };
  }

  if (screen === "callout") {
    const calls = [
      { title: "180", sub: "One hundred and eighty!", tone: "max" },
      { title: "Bust", sub: `Back to ${game.players[game.current].remaining}`, tone: "bust" },
      { title: "140", sub: "Ton" },
      { title: "45", sub: `${game.players[game.current].remaining} to go` },
      { title: "Game shot", sub: `${names[0]} checks out 121`, tone: "win" },
    ];
    return { ...base, phase: "turnover", game, callout: { id: `${seed}`, ...calls[Math.floor(random() * calls.length)] } };
  }
  return { ...base, phase: "aim", game, callout: null };
}
