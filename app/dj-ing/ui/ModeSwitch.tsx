"use client";

import { MODES, MODE_LABEL, type Mode } from "./modes";

/** The three modes in the overlay's top bar: switching only changes what is shown, never the sound. */
export default function ModeSwitch({ mode, onMode }: { mode: Mode; onMode: (mode: Mode) => void }) {
  return (
    <div className="booth-card booth-seg" role="group" aria-label="Help">
      {MODES.map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => onMode(m)}>
          {MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}
