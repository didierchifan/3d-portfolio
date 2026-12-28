"use client";

import { MODES, MODE_LABEL, MODE_NOTE, type Mode } from "./modes";

type Props = {
  mode: Mode;
  onMode: (mode: Mode) => void;
  /** Starts the audio: called from the click itself, as browsers require. */
  onStart: () => void;
  starting: boolean;
  error: string | null;
};

/**
 * The first thing a visitor sees, over the booth: what it is, how much help they want (changeable later
 * without stopping anything), a word on headphones, and the button that starts the audio.
 */
export default function IntroScreen({ mode, onMode, onStart, starting, error }: Props) {
  return (
    <div className="booth-intro">
      <div className="booth-card booth-intro__card" role="dialog" aria-labelledby="booth-intro-title">
        <div className="booth-intro__head">
          <h2 id="booth-intro-title">DJ booth</h2>
          <p className="booth-intro__lede">
            Two Technics SL-1200MK7s and an Ecler WARM4. Nothing is synced: you match the records by ear, with the pitch
            faders and your hands on the platters.
          </p>
        </div>

        <fieldset className="booth-modes">
          <legend>How much help?</legend>
          {MODES.map((m) => (
            <label key={m} className="booth-mode">
              <input type="radio" name="booth-mode" value={m} checked={mode === m} onChange={() => onMode(m)} />
              <strong>{MODE_LABEL[m]}</strong>
              <span>{MODE_NOTE[m]}</span>
            </label>
          ))}
          <p className="booth-muted">You can change it at any time; the music carries on.</p>
        </fieldset>

        <p className="booth-intro__phones">
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path
              d="M3.5 12.5v-2a6.5 6.5 0 0 1 13 0v2M3.5 12.5h1.75a1 1 0 0 1 1 1v2.75a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1zm13 0h-1.75a1 1 0 0 0-1 1v2.75a1 1 0 0 0 1 1h.75a1 1 0 0 0 1-1z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
          <span>
            <strong>Wear headphones.</strong> The booth starts with them on one ear: the record you cue in your left ear, the
            room in your right.
          </span>
        </p>

        <button type="button" className="booth-primary booth-intro__start" onClick={onStart} disabled={starting}>
          {starting ? "Starting…" : "Start"}
        </button>
        {error && <p className="booth-error">{error}</p>}
      </div>
    </div>
  );
}
