"use client";

import { useCallback, useEffect, useRef } from "react";
import { draggedKnob, knobAngle, steppedKnob } from "@/app/dj-ing/input/knob";

type Props = {
  /** Printed under the knob, as on the panel. */
  label: string;
  /** Its accessible name ("Channel 2 bass"). */
  name: string;
  /** Where it starts. After that the knob keeps its own position and reports changes. */
  value: number;
  /** Where a double-click puts it; null for no double-click (a channel volume should never jump to 0). */
  defaultValue: number | null;
  onChange: (position: number) => void;
  /** What the position means ("−3.0 dB"), for screen readers and the lab's readout. */
  read: (position: number) => string;
  size?: "s" | "m" | "l";
  /** On the panel but not in the sound yet. */
  dim?: boolean;
};

/**
 * A rotary pot: drag up to turn it clockwise, Shift for 10× finer, wheel and arrows in 1% steps,
 * double-click for its default. Every pointer drives its own knob, so two hands can turn two at once.
 * Moving it re-renders nothing: the cap and the readout are written straight into the DOM.
 */
export default function Knob({ label, name, value, defaultValue, onChange, read, size = "m", dim = false }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const cap = useRef<HTMLSpanElement>(null);
  const out = useRef<HTMLSpanElement>(null);
  const position = useRef(value);
  const live = useRef({ onChange, read, defaultValue });
  live.current = { onChange, read, defaultValue };
  const drag = useRef<{ id: number; y: number; from: number; fine: boolean } | null>(null);

  const show = useCallback(() => {
    const p = position.current;
    const text = live.current.read(p);
    if (cap.current) cap.current.style.transform = `rotate(${knobAngle(p)}rad)`;
    if (out.current) out.current.textContent = text;
    root.current?.setAttribute("aria-valuenow", String(Math.round(p * 1000) / 10));
    root.current?.setAttribute("aria-valuetext", text);
  }, []);

  const set = useCallback(
    (next: number) => {
      if (next === position.current) return;
      position.current = next;
      show();
      live.current.onChange(next);
    },
    [show]
  );

  // what a position reads depends on the mixer's laws too, which can change under it
  useEffect(show);

  // the wheel needs a non-passive listener to keep the page from scrolling
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY !== 0) set(steppedKnob(position.current, e.deltaY < 0 ? 1 : -1, e.shiftKey));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [set]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    drag.current = { id: e.pointerId, y: e.clientY, from: position.current, fine: e.shiftKey };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (e.shiftKey !== d.fine) {
      // re-anchor, so switching precision never jumps the knob
      d.fine = e.shiftKey;
      d.y = e.clientY;
      d.from = position.current;
    }
    set(draggedKnob(d.from, d.y - e.clientY, d.fine));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const steps = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    let next: number | null = null;
    if (steps) next = steppedKnob(position.current, steps, e.shiftKey);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 1;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    set(next);
  };

  const onDoubleClick = () => {
    const reset = live.current.defaultValue;
    if (reset !== null) set(reset);
  };

  return (
    <div className={`mx-knob mx-knob--${size}${dim ? " mx-knob--dim" : ""}`} title={dim ? "On the panel, not in the sound yet" : undefined}>
      <div
        ref={root}
        className="mx-knob__dial"
        role="slider"
        tabIndex={0}
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position.current * 1000) / 10}
        aria-valuetext={read(position.current)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        onDoubleClick={onDoubleClick}
      >
        <span ref={cap} className="mx-knob__cap" />
      </div>
      <span className="mx-knob__label">{label}</span>
      <span ref={out} className="mx-knob__value mx-num" aria-hidden="true" />
    </div>
  );
}
