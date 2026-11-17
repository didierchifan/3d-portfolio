"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import Studio, { cardVars } from "./Studio";

const EASE_OUT = [0.23, 1, 0.32, 1];

// a mouse click shouldn't leave focus on a button, or Space would press it again
// instead of throwing
export const blurAfterClick = (e) => {
  if (e.detail > 0) e.currentTarget.blur();
};

// The darts HUD as a pure view: a look, the game's view model (hud/model.js), the
// layout (layout.js) and the actions. Production feeds it the store; the lab feeds
// it seeded sample games.
export default function HudView({ look, view, layout, actions, seed }) {
  const reduceMotion = useReducedMotion();
  const { board } = layout;
  const boardBox = {
    left: board.x - board.size / 2,
    top: board.y - board.size / 2,
    width: board.size,
    height: board.size,
  };
  // the setup and game-over cards: over the board, or on phones in the score's
  // place below it, so the board stays in view
  const panel = layout.panels[0];
  const cardBox = layout.phone ? { left: panel.x, top: panel.y, width: panel.w, height: panel.h } : boardBox;
  // On phones the setup gets the whole height: the game step sits low, under the
  // board, and the names step rises to the top, clear of the keyboard.
  const setupBox = layout.phone
    ? { left: panel.x, top: layout.top + 8, width: panel.w, height: panel.y + panel.h - layout.top - 8 }
    : boardBox;
  const fade = {
    initial: { opacity: 0, y: reduceMotion ? 0 : 8 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } },
    exit: { opacity: 0, transition: { duration: 0.15 } },
  };

  return (
    <div className={`darts-hud ${layout.phone ? "is-phone" : ""}`} style={cardVars(look)}>
      {/* on phones the score area covers the nav bar edge to edge, like the top strip */}
      {layout.phone && <div className="darts-phone-cover" style={{ top: panel.y - 6 }} aria-hidden="true" />}

      <Controls view={view} actions={actions} layout={layout} />

      {/* until the first dart, how to throw one */}
      <AnimatePresence>
        {view.phase === "aim" && view.thrown === 0 && (
          <motion.p
            key="hint"
            className="darts-hint"
            // under the board, or over its foot on phones, where the scoreboard is below
            style={{ left: board.x, top: boardBox.top + board.size + (layout.phone ? -30 : 6) }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: 0.8, duration: 0.25 } }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            {layout.phone ? "Touch and hold to steady your hand, let go to throw" : "Hold to steady your hand, release to throw"}
          </motion.p>
        )}
      </AnimatePresence>

      {view.phase !== "setup" &&
        layout.panels.map((panel) => (
          <motion.div
            key={panel.id}
            className="darts-panel"
            style={{ left: panel.x, top: panel.y, width: panel.w, height: panel.h }}
            {...fade}
          >
            <Studio.Scoreboard panel={panel} view={view} look={look} seed={seed} phone={layout.phone} />
          </motion.div>
        ))}

      <AnimatePresence>
        {view.phase === "setup" && (
          <motion.div key="setup" className="darts-over-board darts-setup" style={setupBox} {...fade}>
            <Studio.Setup setup={view.setup} best={view.best} onStart={actions.start} look={look} seed={seed} />
          </motion.div>
        )}
        {view.phase === "over" && (
          <motion.div key="over" className="darts-over-board" style={cardBox} {...fade}>
            <Studio.GameOver view={view} actions={actions} look={look} seed={seed} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="darts-callout-spot" style={{ ...boardBox, top: boardBox.top + board.size * 0.56, height: board.size * 0.4 }}>
        <AnimatePresence>
          {view.phase === "turnover" && view.callout && (
            <motion.div
              key={view.callout.id}
              initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ type: "spring", duration: 0.4, bounce: 0.25 }}
            >
              <Studio.Callout callout={view.callout} look={look} seed={seed} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// New game, sound, leave: along the top on desktop, over the nav strip on phones.
function Controls({ view, actions, layout }) {
  return (
    <div className="darts-controls" style={{ height: layout.phone ? layout.top : undefined }}>
      <div className="darts-controls__rail">
        {view.phase !== "setup" && (
          <button type="button" className="darts-control" onClick={(e) => { actions.openSetup(); blurAfterClick(e); }}>
            New game
          </button>
        )}
        <button
          type="button"
          className="darts-control darts-control--icon"
          onClick={(e) => {
            actions.toggleMuted();
            blurAfterClick(e);
          }}
          aria-label={view.muted ? "Turn the sound on" : "Turn the sound off"}
        >
          <SoundIcon muted={view.muted} />
        </button>
        <button type="button" className="darts-control" onClick={actions.leave}>
          Leave
          {!layout.phone && <kbd>Esc</kbd>}
        </button>
      </div>
    </div>
  );
}

function SoundIcon({ muted }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 6h2.2L8 3.2v9.6L4.7 10H2.5z" fill="currentColor" />
      {muted ? (
        <path d="m10.5 6 3.5 4m0-4-3.5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      ) : (
        <path d="M10.5 5.6a3.2 3.2 0 0 1 0 4.8M12.3 3.8a5.8 5.8 0 0 1 0 8.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      )}
    </svg>
  );
}
