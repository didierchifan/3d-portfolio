"use client";
// The name, top centre, with punctoranj's logo dot living beside it (dot.js): it potters
// in a yard on each side of the word and now and then leaps clean over it.
import { forwardRef, useEffect, useRef } from "react";
import { dotLife } from "./dot";

/** One of the dot's units, in em: the dot is 6 across (14.4px at the name's 40px). Matches --u in home.css. */
const UNIT_EM = 0.06;
const WORD = "Didier";

const Name = forwardRef(function Name({ hidden = false, knobs }, ref) {
  const box = useRef(null);
  const dot = useRef(null);
  const life = useRef(null);

  useEffect(() => {
    const el = box.current;
    if (!el || !dot.current) return;
    // The far yard's outer corner, in units from home: the content box less the dot's own width.
    const measure = () => {
      const u = parseFloat(getComputedStyle(el).fontSize) * UNIT_EM;
      return { u, far: el.clientWidth / u - 6 };
    };
    const current = dotLife(dot.current, { measure, knobs });
    life.current = current;
    const ro = new ResizeObserver(() => current.relayout());
    ro.observe(el);
    document.fonts?.ready.then(() => current.relayout());
    return () => {
      ro.disconnect();
      current.stop();
      life.current = null;
    };
  }, [knobs]);

  // During a trip it finishes what it is doing and keeps still.
  useEffect(() => life.current?.hold(hidden), [hidden]);

  return (
    <h1
      ref={(el) => {
        box.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      className="hd-name"
      data-hidden={hidden ? "" : undefined}
      aria-label={WORD}
    >
      {/* the square: an empty inline-block sits on the baseline; it takes no room, the yards do */}
      <span ref={dot} className="hd-name__dot hd-name__mover" aria-hidden="true" />
      {/* sentence case in the source; the CSS sets it in capitals. A box per letter, for the lock
          screen, which lifts them one by one (Home.jsx); read whole, from the label. */}
      <span className="hd-name__word" aria-hidden="true">
        {[...WORD].map((letter, i) => (
          <span key={i} className="hd-name__letter hd-name__mover">
            {letter}
          </span>
        ))}
      </span>
    </h1>
  );
});

export default Name;
