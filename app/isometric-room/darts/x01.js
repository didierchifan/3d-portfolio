// x01 rules (101, 301, 501), double out: pure functions, no React, no three.
//
// Every player starts on the variant's number and counts down. A turn is three
// darts. The finishing dart must be a double, and the inner bull counts as one.
// Going below zero, leaving exactly 1, or reaching zero on anything but a double
// is a bust: the turn's darts don't count and the score goes back to where the
// turn started.

export const VARIANTS = [101, 301, 501];
export const DARTS_PER_TURN = 3;

export const isDouble = (hit) => hit.ring === "double" || hit.ring === "bullseye";

export function newGame({ variant, names }) {
  return {
    variant,
    players: names.map((name) => ({ name, remaining: variant, turns: [], darts: 0, scored: 0 })),
    current: 0,
    // the turn in progress: its darts, the score it started from, and how it ended
    // (null while it's still going, then "scored", "bust" or "checkout")
    turn: { hits: [], from: variant, end: null },
    winner: null,
  };
}

// Throws one dart (a scoreAt() result) for the player whose turn it is.
export function throwDart(game, hit) {
  if (game.winner !== null || game.turn.end) return game;
  const player = game.players[game.current];
  const hits = [...game.turn.hits, hit];
  const left = player.remaining - hit.value;

  let end = null;
  let remaining = left;
  if (left < 0 || left === 1 || (left === 0 && !isDouble(hit))) {
    end = "bust";
    remaining = game.turn.from;
  } else if (left === 0) {
    end = "checkout";
  } else if (hits.length === DARTS_PER_TURN) {
    end = "scored";
  }

  const turn = { hits, from: game.turn.from, end };
  let players = game.players.map((p, index) =>
    index === game.current ? { ...p, remaining, darts: p.darts + 1 } : p
  );
  if (end) {
    const scored = end === "bust" ? 0 : game.turn.from - remaining;
    players = players.map((p, index) =>
      index === game.current
        ? { ...p, scored: p.scored + scored, turns: [...p.turns, { hits, from: turn.from, to: remaining, scored, bust: end === "bust" }] }
        : p
    );
  }
  return {
    ...game,
    players,
    turn,
    winner: end === "checkout" ? game.current : null,
  };
}

// After a finished turn: the next player steps up.
export function nextTurn(game) {
  if (game.winner !== null || !game.turn.end) return game;
  const current = (game.current + 1) % game.players.length;
  return { ...game, current, turn: { hits: [], from: game.players[current].remaining, end: null } };
}

export const dartsLeft = (game) => DARTS_PER_TURN - game.turn.hits.length;

// Points per three darts, the figure darts players quote, over finished turns.
export function average(player) {
  const darts = player.turns.reduce((count, turn) => count + turn.hits.length, 0);
  return darts ? (player.scored / darts) * 3 : 0;
}
