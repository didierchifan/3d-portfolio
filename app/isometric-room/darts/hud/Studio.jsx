"use client";

import { Fragment, useEffect, useRef, useState } from "react";

import { VARIANTS } from "../x01";
import { blurAfterClick } from "./HudView";

// The scoreboard, setup, calls and game-over card, in the site's own language:
// #181818 cards like its tooltips, #f5f5f7 ink, the orange of its dots for what
// matters now, and the time travel's Archivo numerals, whose width axis squeezes
// and stretches as a score changes.

const special = (label) => /^[TD]/.test(label) || label === "Bull" || label === "25";
const pillTone = (label) => (label === "Miss" ? "is-miss" : special(label) ? "is-hot" : "");

// a dash until a turn is finished: 0.0 would read as a bad turn
const avg = (player) => (player.history.length ? player.average.toFixed(1) : "—");

// why there's no route to show
function noOut(player) {
  if (player.won) return `Checked out ${player.finish}`;
  if (player.over) return "—";
  if (player.remaining > 170) return "No out above 170";
  if (player.outDarts < 3) return `No out with ${player.outDarts} dart${player.outDarts > 1 ? "s" : ""}`;
  return "No three-dart out";
}

// the look's card knobs, as the CSS variables hud.css reads (set on the HUD's root)
export function cardVars(look) {
  const cards = look.ui.cards;
  return {
    "--studio-panel": cards.panel,
    "--studio-alpha": cards.opacity,
    "--studio-stretch": `${cards.stretch}%`,
    "--studio-radius": `${cards.radius}px`,
    "--studio-accent": look.ui.accent,
  };
}

// a remaining score: a new value arrives squeezed and stretches out to width
function Score({ value, className = "" }) {
  return (
    <span key={value} className={`studio-score ${className}`}>
      {value}
    </span>
  );
}

function Pills({ labels, slots = 0, next = -1 }) {
  const cells = Array.from({ length: Math.max(slots, labels.length) }, (_, i) => labels[i] ?? null);
  return (
    <span className="studio-pills">
      {cells.map((label, i) => (
        <span key={i} className={`studio-pill ${label ? pillTone(label) : "is-empty"} ${i === next ? "is-next" : ""}`}>
          {label ?? ""}
        </span>
      ))}
    </span>
  );
}

function PlayerCard({ player, color, look, compact }) {
  // phones keep the last three turns; the panel is shorter there
  const rows = player.history.slice(-(compact ? Math.min(3, look.ui.cards.history) : look.ui.cards.history)).reverse();
  return (
    <div className={`studio-card ${player.up ? "is-up" : ""} ${player.won ? "is-won" : ""}`}>
      <div className="studio-card__head">
        <span className="studio-dot" style={{ background: color }} aria-hidden="true" />
        <span className="studio-name">{player.name}</span>
        {player.up && <span className="studio-badge">Throwing</span>}
      </div>

      <div className="studio-remaining" aria-label={`${player.remaining} to go`}>
        <Score value={player.remaining} />
      </div>

      <div className="studio-turn" aria-label="This turn">
        <Pills labels={player.up ? player.turn : []} slots={3} />
        {/* from the second dart on: after one it would only repeat that dart */}
        {player.up && player.turn.length > 1 && <span className="studio-turn__total">{player.turnScored}</span>}
      </div>

      <div className="studio-out">
        <span className="studio-eyebrow">Checkout</span>
        {player.out ? (
          <Pills labels={player.out} next={player.up ? 0 : -1} />
        ) : (
          <span className="studio-out__none">{noOut(player)}</span>
        )}
      </div>

      <dl className="studio-stats">
        <div>
          <dt>Avg</dt>
          <dd>{avg(player)}</dd>
        </div>
        <div>
          <dt>Darts</dt>
          <dd>{player.darts}</dd>
        </div>
      </dl>

      {rows.length > 0 && (
        <ol className="studio-history" aria-label="Turns, latest first">
          {rows.map((row, i) => (
            <li key={player.history.length - i}>
              <span className={row.bust ? "is-bust" : ""}>{row.bust ? "Bust" : row.scored}</span>
              <span className={i === 0 ? "" : "is-old"}>{row.to}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// on your own, the second card keeps the practice numbers
function SoloCard({ view }) {
  const player = view.players[0];
  const best = view.best?.[view.variant];
  return (
    <div className="studio-card studio-card--solo">
      <div className="studio-card__head">
        <span className="studio-name">Practice · {view.variant}</span>
      </div>
      <dl className="studio-stats studio-stats--big">
        <div>
          <dt>Darts</dt>
          <dd>
            <Score value={player.darts} className="studio-score--mid" />
          </dd>
        </div>
        <div>
          <dt>Avg</dt>
          <dd>{avg(player)}</dd>
        </div>
        <div>
          <dt>Best</dt>
          <dd>{best ? `${best} darts` : "—"}</dd>
        </div>
      </dl>
    </div>
  );
}

function Scoreboard({ panel, view, look, phone }) {
  const colors = look.ui.players;
  if (phone)
    return (
      <div className="studio-columns">
        {view.players.map((player) => (
          <PlayerCard key={player.index} player={player} color={colors[player.index]} look={look} compact />
        ))}
      </div>
    );
  const index = panel.id === "left" ? 0 : 1;
  return (
    <div className="studio-side">
      {view.players[index] ? (
        <PlayerCard player={view.players[index]} color={colors[index]} look={look} />
      ) : (
        view.players.length === 1 && <SoloCard view={view} />
      )}
    </div>
  );
}

function Segmented({ options, value, onChange, label, big }) {
  return (
    <div className={`studio-segmented ${big ? "studio-segmented--big" : ""}`} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// A new game in two steps: the game and how many play, then who's playing.
function Setup({ setup, onStart, look }) {
  const [step, setStep] = useState("game"); // game | names
  const [players, setPlayers] = useState(setup.players);
  const [variant, setVariant] = useState(setup.variant);
  // last game's names come back, so a rematch tomorrow is two Enters
  const [names, setNames] = useState(() => [0, 1].map((i) => setup.names[i] ?? ""));
  const fields = useRef([]);

  const start = () => onStart({ players, variant, names: names.map((name) => name.trim()) });

  // Enter moves the setup on from anywhere, not only from a field: Next, then
  // Game on. Esc on the names step goes back a step instead of leaving the game.
  const keys = useRef();
  keys.current = { step, start };
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && keys.current.step === "names") {
        // window's capture phase runs before the room's own Esc handler
        e.stopPropagation();
        setStep("game");
        return;
      }
      if (e.key !== "Enter" || e.target.closest?.("button, a, input, textarea, select")) return;
      e.preventDefault();
      if (keys.current.step === "game") setStep("names");
      else keys.current.start();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // the names step opens on the first field, ready to type
  useEffect(() => {
    if (step === "names") fields.current[0]?.focus({ preventScroll: true });
  }, [step]);

  return (
    <form
      className="studio-dialog studio-dialog--setup"
      data-step={step}
      onSubmit={(e) => {
        e.preventDefault();
        if (step === "game") setStep("names");
        else start();
      }}
    >
      {/* keyed, so the steps never share elements (a tapped Next would hand its
          state to Game on) */}
      {step === "game" ? (
        <Fragment key="game">
          <div className="studio-dialog__head">
            <span className="studio-title">New game</span>
            <span className="studio-eyebrow">Double out</span>
          </div>

          <Segmented
            label="Game"
            big
            value={variant}
            onChange={setVariant}
            options={VARIANTS.map((v) => ({ value: v, label: v }))}
          />
          <Segmented
            label="Players"
            value={players}
            onChange={setPlayers}
            options={[
              { value: 1, label: "1 Player" },
              { value: 2, label: "2 Players" },
            ]}
          />

          <button type="submit" className="studio-primary studio-dialog__go">
            Next
          </button>
        </Fragment>
      ) : (
        <Fragment key="names">
          <div className="studio-dialog__head">
            <button type="button" className="studio-back" onClick={() => setStep("game")} aria-label="Back to the game">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <span className="studio-title">Who’s playing?</span>
            <span className="studio-eyebrow">
              {variant} · {players === 1 ? "Solo" : "2 Players"}
            </span>
          </div>

          <div className="studio-names">
            {Array.from({ length: players }, (_, i) => {
              const last = i === players - 1;
              return (
                <label key={i} className="studio-name-field">
                  <span className="studio-name-field__label">
                    <span className="studio-dot" style={{ background: look.ui.players[i] }} aria-hidden="true" />
                    Player {i + 1}
                  </span>
                  <span className="studio-field">
                    <input
                      ref={(input) => (fields.current[i] = input)}
                      value={names[i]}
                      placeholder="Name"
                      maxLength={14}
                      autoComplete="off"
                      autoCapitalize="words"
                      spellCheck={false}
                      enterKeyHint={last ? "go" : "next"}
                      // a remembered name is selected, so typing replaces it
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setNames((current) => Object.assign([...current], { [i]: e.target.value }))}
                      onKeyDown={(e) => {
                        // Enter in the first name goes on to the second
                        if (e.key === "Enter" && !last) {
                          e.preventDefault();
                          fields.current[i + 1]?.focus();
                        }
                      }}
                    />
                  </span>
                </label>
              );
            })}
          </div>
          <p className="studio-hint">
            {players === 1 ? "Optional. Left empty, you play as “Player 1”." : "Optional. Empty names play as “Player 1” and “Player 2”."}
          </p>

          <button type="submit" className="studio-primary studio-dialog__go">
            Game on
          </button>
        </Fragment>
      )}
    </form>
  );
}

function Callout({ callout, look }) {
  return (
    <div className={`studio-callout studio-callout--${callout.tone ?? "plain"}`}>
      <span className="studio-callout__title">{callout.title}</span>
      <span className="studio-callout__sub">{callout.sub}</span>
    </div>
  );
}

function GameOver({ view, actions, look }) {
  const winner = view.players[view.winner];
  const solo = view.players.length === 1;
  const finish = winner.history[winner.history.length - 1]?.scored;
  return (
    <div className="studio-dialog">
      <div className="studio-dialog__head">
        <span className="studio-eyebrow studio-eyebrow--hot">Game shot</span>
        <span className="studio-eyebrow">{view.variant}</span>
      </div>
      <p className="studio-winner">{solo ? `${winner.darts} darts` : winner.name}</p>
      <p className="studio-muted">
        {solo ? `Checked out ${finish}` : `Checks out ${finish} in ${winner.darts} darts`}
        {solo && view.newBest && <span className="studio-new"> · New best</span>}
      </p>

      <table className="studio-table">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Player</span>
            </th>
            <th scope="col">Avg</th>
            <th scope="col">Darts</th>
            <th scope="col">Left</th>
          </tr>
        </thead>
        <tbody>
          {view.players.map((p) => (
            <tr key={p.index}>
              <th scope="row">
                <span className="studio-dot" style={{ background: look.ui.players[p.index] }} aria-hidden="true" />
                {p.name}
              </th>
              <td>{avg(p)}</td>
              <td>{p.darts}</td>
              <td>{p.remaining}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="studio-actions">
        <button type="button" className="studio-primary" onClick={(e) => { actions.rematch(); blurAfterClick(e); }}>
          Play again
        </button>
        <button type="button" className="studio-ghost" onClick={(e) => { actions.openSetup(); blurAfterClick(e); }}>
          New game
        </button>
      </div>
    </div>
  );
}

const Studio = { Scoreboard, Setup, Callout, GameOver };
export default Studio;
