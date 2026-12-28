"use client";

import { useEffect, useRef } from "react";
import { type FaderState, draggedPosition, formatPitch, pitchOf, steppedPosition } from "@/app/dj-ing/input/fader";

/** Fader travel on screen, px. */
const TRAVEL = 220;

type Props = { state: FaderState; onPosition: (position: number) => void; label: string };

/**
 * The pitch fader, vertical like the deck's: towards you (down) is faster. Drag 1:1; hold Shift, or put
 * a second finger down, for 10× finer. Wheel and arrow keys step 0.02%. No centre click.
 */
export default function PitchFader({ state, onPosition, label }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef(state);
  latest.current = state;
  const onPositionRef = useRef(onPosition);
  onPositionRef.current = onPosition;
  const drag = useRef<{ id: number; y: number; from: number; fine: boolean; pointers: Set<number> } | null>(null);

  // The wheel needs a non-passive listener to keep the page from scrolling.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY === 0) return;
      onPositionRef.current(steppedPosition(latest.current, e.deltaY > 0 ? 1 : -1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const current = drag.current;
    if (current) {
      // a second finger: finer from here on
      current.pointers.add(e.pointerId);
      return;
    }
    drag.current = { id: e.pointerId, y: e.clientY, from: latest.current.position, fine: e.shiftKey, pointers: new Set([e.pointerId]) };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const fine = e.shiftKey || d.pointers.size > 1;
    if (fine !== d.fine) {
      // re-anchor, so switching precision never jumps the fader
      d.fine = fine;
      d.y = e.clientY;
      d.from = latest.current.position;
    }
    onPositionRef.current(draggedPosition(d.from, e.clientY - d.y, TRAVEL, fine));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.pointers.delete(e.pointerId);
    if (e.pointerId === d.id || d.pointers.size === 0) drag.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const steps = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[e.key];
    if (!steps) return;
    e.preventDefault();
    e.stopPropagation();
    onPosition(steppedPosition(state, steps));
  };

  const pitch = pitchOf(state);
  const lowest = 0 - state.range;
  const ticks = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
  return (
    <div className="bench-fader">
      <div
        ref={root}
        className="bench-fader__track"
        style={{ height: TRAVEL + 28 }}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={lowest}
        aria-valuemax={state.range}
        aria-valuenow={Math.round(pitch * 10000) / 100}
        aria-valuetext={formatPitch(pitch)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        {ticks.map((k) => (
          <span key={k} className="bench-fader__tick" style={{ top: 14 + ((k + 4) / 8) * TRAVEL }}>
            {k === 0 ? "0" : `${k < 0 ? "−" : "+"}${(Math.abs(k) * state.range) / 4}`}
          </span>
        ))}
        <span className="bench-fader__slot" />
        <span className="bench-fader__cap" style={{ top: ((state.position + 1) / 2) * TRAVEL }} />
      </div>
    </div>
  );
}
