// What a scoreboard shows, worked out from the game: the same for every skin.

import { checkout } from "../checkout";
import { average, dartsLeft } from "../x01";

export function viewModel(state) {
  const { phase, setup, game, callout, best, newBest, muted, thrown } = state;
  if (!game) return { phase, setup, players: [], callout, best, newBest, muted, thrown };
  const aiming = phase === "aim" || phase === "flight";
  const players = game.players.map((player, index) => {
    const up = index === game.current && game.winner === null;
    return {
      index,
      name: player.name,
      remaining: player.remaining,
      // the chalker's column: every finished turn, what it scored and what it left
      history: player.turns.map((turn) => ({ scored: turn.scored, to: turn.to, bust: turn.bust })),
      turn: up ? game.turn.hits.map((hit) => hit.label) : [],
      turnScored: up ? game.turn.from - player.remaining : 0,
      average: average(player),
      darts: player.darts,
      up,
      won: game.winner === index,
      over: game.winner !== null,
      finish: player.turns.at(-1)?.scored ?? 0,
      // the out for the darts they have in hand (or a full turn's, when it's not their
      // go), while the game is still on
      outDarts: up && aiming ? dartsLeft(game) : 3,
      out: game.winner === null ? checkout(player.remaining, up && aiming ? dartsLeft(game) : 3) : null,
    };
  });
  return {
    phase,
    setup,
    variant: game.variant,
    players,
    current: game.current,
    winner: game.winner,
    callout,
    best,
    newBest,
    muted,
    thrown,
  };
}
