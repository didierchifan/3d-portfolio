"use client";

import { useEffect, useRef, useState } from "react";
import type { CameraPreset } from "@/app/dj-ing/scene/Booth";
import type { Mode } from "./modes";

type Step = { title: string; body: string; preset: CameraPreset };

/** Three steps, no more: start a record, cue the next, match them. The camera goes where each step points. */
function steps(mode: Exclude<Mode, "pro">): Step[] {
  const match =
    mode === "notdj"
      ? "Move B's pitch fader until the beat markers on the display are spaced alike (towards you is faster). Then push B's label to catch up, or drag a finger on its platter edge to hold it back, until the markers meet at the middle line. The line under the display says which way. Bring B in with channel 3's volume."
      : "Move B's pitch fader until its BPM reads like A's (towards you is faster). Then push B's label to catch up, or drag a finger on its platter edge to hold it back, until the two kicks sound as one. Bring B in with channel 3's volume.";
  return [
    {
      title: "Start deck A",
      body: "Press START · STOP, then drag the arm by its headshell onto the record and let go. Deck A plays to the room through channel 2.",
      preset: "deckA",
    },
    {
      title: "Cue deck B",
      body: "Start B and drop its needle too. You hear it in your left ear only: channel 3's PFL is on. Hold the record still with a finger and let it go on one of A's beats.",
      preset: "deckB",
    },
    { title: "Match them by ear", body: match, preset: "booth" },
  ];
}

type Props = {
  mode: Exclude<Mode, "pro">;
  onPreset: (preset: CameraPreset) => void;
  /** Finished or skipped: it won't come back on this browser. */
  onDone: () => void;
};

/** The first visit's walkthrough, for modes 2 and 3 only. Skippable at any step (Esc). */
export default function Coach({ mode, onPreset, onDone }: Props) {
  const [step, setStep] = useState(0);
  const list = steps(mode);
  const current = list[step];
  const last = step === list.length - 1;
  const preset = useRef(onPreset);
  preset.current = onPreset;

  useEffect(() => {
    preset.current(list[step].preset);
    // the list only changes with the mode; the step decides the camera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onDone();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onDone]);

  return (
    <section className="booth-card booth-coach" role="dialog" aria-labelledby="booth-coach-title">
      <p className="booth-coach__count">
        {step + 1} of {list.length}
      </p>
      <h2 id="booth-coach-title">{current.title}</h2>
      <p aria-live="polite">{current.body}</p>
      <div className="booth-coach__actions">
        <button type="button" onClick={onDone}>
          Skip <kbd>Esc</kbd>
        </button>
        <div>
          {step > 0 && (
            <button type="button" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button type="button" className="booth-primary" onClick={() => (last ? onDone() : setStep(step + 1))}>
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </section>
  );
}
