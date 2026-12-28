"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { beatsAt, effectiveBpm } from "@/app/dj-ing/engine/beat";
import type { PhysicsConfig } from "@/app/dj-ing/engine/config";
import type { DeckHandle, DeckView } from "@/app/dj-ing/engine/engine";
import { DISC } from "@/app/dj-ing/engine/groove";
import type { Speed, VinylRecord } from "@/app/dj-ing/engine/types";
import { type FaderState, formatPitch, pitchOf, steppedPosition } from "@/app/dj-ing/input/fader";
import { PlatterGesture, keyPressure } from "@/app/dj-ing/input/platter";
import PitchFader from "./PitchFader";
import Platter2D, { drawPlatter } from "./Platter2D";

/** What the bench drives each deck panel with: one call per frame, the shortcuts, and the physics. */
export type DeckApi = {
  frame: (view: DeckView | null, now: number) => void;
  toggleRun: () => void;
  /** A held nudge (key or button): −1 slows, +1 pushes, 0 lets go. Pressure ramps up while held. */
  nudge: (direction: -1 | 0 | 1) => void;
  stepPitch: (steps: number) => void;
  hold: (on: boolean) => void;
  handOn: () => boolean;
  setPhysics: (physics: PhysicsConfig) => void;
};

type Props = {
  name: "A" | "B";
  deck: DeckHandle;
  records: VinylRecord[];
  physics: PhysicsConfig;
  register: (name: "A" | "B", api: DeckApi | null) => void;
};

const TAU = 2 * Math.PI;

const clock = (sec: number) => {
  const sign = sec < 0 ? "−" : "";
  const s = Math.abs(sec);
  return `${sign}${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
};

const signed = (value: number, digits: number) => `${value < 0 ? "−" : "+"}${Math.abs(value).toFixed(digits)}`;

/** Pointer handlers for a button that acts while it's held down. */
const whileHeld = (on: () => void, off: () => void) => ({
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    on();
  },
  onPointerUp: off,
  onPointerCancel: off,
  onLostPointerCapture: off,
  onKeyDown: (e: React.KeyboardEvent) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      on();
    }
  },
  onKeyUp: (e: React.KeyboardEvent) => {
    if (e.key === " " || e.key === "Enter") off();
  },
});

/**
 * One turntable with plain controls: a platter to put a hand on, the pitch fader, the buttons, the arm.
 * Discrete changes are React state; everything that moves is written straight into the DOM per frame.
 */
export default function DeckPanel({ name, deck, records, physics, register }: Props) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => deck.subscribe(refresh), [deck]);

  const [power, setPower] = useState(true);
  const [speed, setSpeed] = useState<Speed>(33);
  const [fader, setFader] = useState<FaderState>({ position: 0, range: 8, reset: false });
  const [armRadius, setArmRadius] = useState(147);
  const [error, setError] = useState<string | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<PlatterGesture | null>(null);
  if (!gesture.current) gesture.current = new PlatterGesture((command) => deck.send(command), physics);
  const armRef = useRef(armRadius);
  armRef.current = armRadius;
  const out = useRef<Record<string, HTMLElement | null>>({});
  const shown = useRef<Record<string, string>>({});
  const speedKeys = useRef(new Set<33 | 45>());

  // the controls as the deck should have them, sent whenever one changes
  useEffect(() => deck.send({ type: "power", on: power }), [deck, power]);
  useEffect(() => deck.send({ type: "speed", speed }), [deck, speed]);
  useEffect(() => deck.send({ type: "pitch", value: pitchOf(fader) }), [deck, fader]);

  // Built once; reads everything live through refs, so the keyboard and the buttons share it.
  const actions = useRef<DeckApi | null>(null);
  const liftRef = useRef<(() => void) | null>(null);
  if (!actions.current) {
    let last: DeckView | null = null;
    let physicsNow = physics;
    let nudge: -1 | 0 | 1 = 0;
    let nudgeSince = 0;
    let holding = false;
    const write = (key: string, text: string) => {
      const el = out.current[key];
      if (el && shown.current[key] !== text) {
        el.textContent = text;
        shown.current[key] = text;
      }
    };
    actions.current = {
      frame(view, now) {
        last = view;
        if (nudge !== 0) deck.send({ type: "nudge", pressure: nudge * keyPressure((now - nudgeSince) / 1000, physicsNow) });
        const current = deck.current;
        if (canvas.current)
          drawPlatter(canvas.current, {
            view,
            record: current?.record ?? null,
            armRadius: armRef.current,
            touching: gesture.current?.touching ?? null,
          });
        if (!view) return;
        write("platter", `${((view.wp * 60) / TAU).toFixed(3)} rpm`);
        write("motor", `${view.power ? "on" : "off"} · ${view.running ? "running" : "stopped"}`);
        if (!current) {
          for (const key of ["time", "beat", "speed", "bpm"]) write(key, "—");
          write("groove", "no record");
          return;
        }
        const { record, map } = current;
        write("speed", `${signed((view.rate - 1) * 100, 2)}%`);
        write("bpm", effectiveBpm(record.bpm, view.rate).toFixed(2));
        if (!view.needle) {
          write("time", "—");
          write("beat", "—");
          write("groove", `needle up, arm over ${armRef.current.toFixed(1)} mm`);
          return;
        }
        write("time", clock(view.sec));
        const beats = beatsAt(view.sec, record.bpm, record.firstDownbeatSec);
        write("beat", beats < 0 ? "—" : `${Math.floor(beats / 4) + 1}.${Math.floor(beats % 4) + 1}`);
        const where = view.t < 0 ? "lead-in" : view.t < map.frames ? "music" : view.t < map.lockFrames ? "run-out" : "locked groove";
        write("groove", `${where} at ${view.radius?.toFixed(2)} mm`);
      },
      toggleRun() {
        deck.send({ type: "run", on: !(last?.running ?? false) });
      },
      nudge(direction) {
        if (direction === nudge) return;
        nudge = direction;
        nudgeSince = performance.now();
        if (direction === 0) deck.send({ type: "nudge", pressure: 0 });
      },
      stepPitch(steps) {
        setFader((state) => ({ ...state, position: steppedPosition(state, steps) }));
      },
      hold(on) {
        if (on === holding || gesture.current?.active) return;
        holding = on;
        deck.send({ type: "hand", mode: on ? "hold" : "none" });
      },
      handOn() {
        return Boolean(gesture.current?.active || nudge !== 0 || holding);
      },
      setPhysics(next) {
        physicsNow = next;
        gesture.current?.setPhysics(next);
      },
    };
    // lifting the arm leaves it where the needle was
    liftRef.current = () => {
      if (last?.needle && last.radius !== null) setArmRadius(Math.round(last.radius * 10) / 10);
      deck.send({ type: "needle", down: false });
    };
  }
  const act = actions.current;

  useEffect(() => {
    register(name, act);
    return () => register(name, null);
  }, [name, act, register]);

  const load = (id: string) => {
    const record = records.find((r) => r.id === id);
    if (!record) return;
    setError(null);
    deck.load(record).catch((e: Error) => setError(e.message));
  };

  // 33 and 45 pressed together select 78
  const pressSpeed = (button: 33 | 45, down: boolean) => {
    const keys = speedKeys.current;
    if (!down) {
      keys.delete(button);
      return;
    }
    keys.add(button);
    setSpeed(keys.size === 2 ? 78 : button);
  };

  const selected = deck.loading?.id ?? deck.current?.record.id ?? "";
  const readout = (key: string) => (el: HTMLElement | null) => {
    out.current[key] = el;
    shown.current[key] = "";
  };

  return (
    <section className="bench-deck" aria-label={`Deck ${name}`}>
      <header className="bench-deck__head">
        <h2>Deck {name}</h2>
        <select value={selected} onChange={(e) => load(e.target.value)} aria-label={`Record on deck ${name}`}>
          <option value="" disabled>
            No record
          </option>
          {records.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title} ({r.rpm})
            </option>
          ))}
        </select>
        <button type="button" onClick={() => deck.unload()} disabled={!deck.current && !deck.loading}>
          Eject
        </button>
        <span className="bench-deck__status" role="status">
          {deck.loading ? `Loading ${deck.loading.title}…` : error ? `Failed: ${error}` : ""}
        </span>
      </header>

      <div className="bench-deck__body">
        <Platter2D ref={canvas} gesture={gesture} hasRecord={Boolean(deck.current)} label={`Deck ${name} platter`} />
        <div className="bench-deck__pitch">
          <PitchFader state={fader} onPosition={(position) => setFader((s) => ({ ...s, position }))} label={`Deck ${name} pitch`} />
          <output className="bench-num bench-deck__pitchval">{formatPitch(pitchOf(fader))}</output>
          <button type="button" onClick={() => setFader((s) => ({ ...s, range: s.range === 8 ? 16 : 8 }))}>
            ±{fader.range}%
          </button>
          <button type="button" aria-pressed={fader.reset} onClick={() => setFader((s) => ({ ...s, reset: !s.reset }))}>
            Reset
          </button>
        </div>
      </div>

      <div className="bench-row">
        <button type="button" aria-pressed={power} onClick={() => setPower((on) => !on)}>
          Power
        </button>
        <button type="button" className="bench-strong" onClick={() => act.toggleRun()} disabled={!power}>
          Start / Stop
        </button>
        <span className="bench-gap" />
        <button type="button" aria-pressed={speed === 33} {...whileHeld(() => pressSpeed(33, true), () => pressSpeed(33, false))}>
          33
        </button>
        <button type="button" aria-pressed={speed === 45} {...whileHeld(() => pressSpeed(45, true), () => pressSpeed(45, false))}>
          45
        </button>
        <span className="bench-hint" aria-live="polite">
          {speed === 78 ? "78" : "both: 78"}
        </span>
      </div>

      <div className="bench-row">
        <label className="bench-slider">
          <span>Arm</span>
          <input
            type="range"
            min={DISC.locked}
            max={DISC.leadIn}
            step={0.1}
            value={armRadius}
            dir="rtl"
            onChange={(e) => setArmRadius(Number(e.target.value))}
            aria-label={`Deck ${name} arm, mm from the spindle`}
          />
          <output className="bench-num">{armRadius.toFixed(1)} mm</output>
        </label>
        <button type="button" onClick={() => deck.send({ type: "needle", down: true, radius: armRadius })} disabled={!deck.current}>
          Lower
        </button>
        <button type="button" onClick={() => liftRef.current?.()}>
          Lift
        </button>
      </div>

      <div className="bench-row">
        <button type="button" {...whileHeld(() => act.hold(true), () => act.hold(false))}>
          Hold record
        </button>
        <button type="button" {...whileHeld(() => act.nudge(-1), () => act.nudge(0))}>
          Slow
        </button>
        <button type="button" {...whileHeld(() => act.nudge(1), () => act.nudge(0))}>
          Push
        </button>
      </div>

      <dl className="bench-read bench-num">
        <div>
          <dt>Time</dt>
          <dd ref={readout("time")} />
        </div>
        <div>
          <dt>Bar.beat</dt>
          <dd ref={readout("beat")} />
        </div>
        <div>
          <dt>Speed vs cut</dt>
          <dd ref={readout("speed")} />
        </div>
        <div>
          <dt>BPM</dt>
          <dd ref={readout("bpm")} />
        </div>
        <div>
          <dt>Platter</dt>
          <dd ref={readout("platter")} />
        </div>
        <div>
          <dt>Motor</dt>
          <dd ref={readout("motor")} />
        </div>
        <div className="bench-read__wide">
          <dt>Groove</dt>
          <dd ref={readout("groove")} />
        </div>
      </dl>
    </section>
  );
}
