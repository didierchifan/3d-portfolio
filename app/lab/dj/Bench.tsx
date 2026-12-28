"use client";

import "./bench.css";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LockDetector, LOCK_BEATS, beatsAt, classify, effectiveBpm, phaseErrorMs } from "@/app/dj-ing/engine/beat";
import { type PhysicsConfig, RANGES, normalizePhysics } from "@/app/dj-ing/engine/config";
import { Engine } from "@/app/dj-ing/engine/engine";
import { MIXER_RANGES, type MixerConfig, normalizeMixer } from "@/app/dj-ing/engine/mixer-config";
import { DECK_CHANNEL, HEADPHONES, type Headphones, type MixerControls, defaultControls } from "@/app/dj-ing/engine/mixer-controls";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import RotateHint from "@/app/dj-ing/ui/RotateHint";
import ConfigPanel from "./ConfigPanel";
import DeckPanel, { type DeckApi } from "./DeckPanel";
import { MIXER_SHOW, PHYSICS_SHOW } from "./labels";
import MixerPanel, { type MixerApi } from "@/app/dj-ing/ui/MixerPanel";

type Props = {
  initialPhysics: unknown;
  initialMixer: unknown;
  records: VinylRecord[];
  physicsPath: string;
  mixerPath: string;
};

type Action = "run" | "slow" | "push" | "faster" | "slower" | "hold" | "pfl";

/** Physical keys (KeyboardEvent.code), so they stay put on any layout. */
const KEYS: Record<string, [deck: 0 | 1, action: Action]> = {
  KeyS: [0, "run"],
  KeyA: [0, "slow"],
  KeyD: [0, "push"],
  KeyW: [0, "faster"],
  KeyX: [0, "slower"],
  KeyQ: [0, "hold"],
  KeyE: [0, "pfl"],
  KeyK: [1, "run"],
  KeyJ: [1, "slow"],
  KeyL: [1, "push"],
  KeyI: [1, "faster"],
  Comma: [1, "slower"],
  KeyU: [1, "hold"],
  KeyO: [1, "pfl"],
};

const HELP: [string, string, string][] = [
  ["S", "K", "start / stop"],
  ["A", "J", "slow the platter (hold: grows from light to full)"],
  ["D", "L", "push the platter (hold)"],
  ["W", "I", "pitch +0.02% (faster)"],
  ["X", ",", "pitch −0.02% (slower)"],
  ["Q", "U", "hold the record"],
  ["E", "O", "PFL on the deck's channel"],
];

const HEADPHONES_LABEL: Record<Headphones, string> = { off: "Off", "one-ear": "One ear", on: "On" };

/** How the bench's mixer starts: deck A playing out on channel 2, deck B down and cued on channel 3. */
const START_CONTROLS: MixerControls = { ...defaultControls(), "ch2.volume": 1, "ch3.pfl": true };

const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "SELECT" || el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !["range", "checkbox", "button", "radio"].includes((el as HTMLInputElement).type);
};

const signed = (value: number, digits: number) => `${value < 0 ? "−" : "+"}${Math.abs(value).toFixed(digits)}`;

/**
 * /lab/dj: two turntables into a WARM4, with plain controls, and the readouts to check by eye what you
 * should be hearing. Hide the numbers to practise by ear.
 */
export default function Bench({ initialPhysics, initialMixer, records, physicsPath, mixerPath }: Props) {
  const initial = useMemo(() => normalizePhysics(initialPhysics), [initialPhysics]);
  const initialMix = useMemo(() => normalizeMixer(initialMixer), [initialMixer]);
  const physicsRef = useRef<PhysicsConfig>(initial);
  const mixerRef = useRef<MixerConfig>(initialMix);
  const [mixerConfig, setMixerConfig] = useState(initialMix);
  const [engine, setEngine] = useState<Engine | null>(null);
  const engineRef = useRef<Engine | null>(null);
  engineRef.current = engine;
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ears, setEars] = useState(false);
  const [headphones, setHeadphones] = useState<Headphones>("one-ear");
  const [extraMs, setExtraMs] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const apis = useRef<[DeckApi | null, DeckApi | null]>([null, null]);
  const mixerApi = useRef<MixerApi | null>(null);
  const out = useRef<Record<string, HTMLElement | null>>({});

  const start = async () => {
    if (starting || engine) return;
    setStarting(true);
    setError(null);
    try {
      // Engine.start creates the AudioContext before its first await: still inside this click
      const started = await Engine.start({ physics: physicsRef.current, mixer: mixerRef.current, controls: START_CONTROLS, headphones });
      setEngine(started);
      const [a, b] = [records.find((r) => r.id === "kiln") ?? records[0], records.find((r) => r.id === "concrete-bloom") ?? records[1]];
      if (a) started.decks[0].load(a).catch((e: Error) => setError(e.message));
      if (b) started.decks[1].load(b).catch((e: Error) => setError(e.message));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  // the tab, iOS interruptions, and a full close when the page goes away
  useEffect(() => {
    if (!engine) return;
    const off = engine.installLifecycle();
    return () => {
      off();
      engine.close();
    };
  }, [engine]);

  useEffect(() => {
    engine?.mixer.setHeadphones(headphones);
  }, [engine, headphones]);

  useEffect(() => {
    if (engine) engine.extraLatency = extraMs / 1000;
  }, [engine, extraMs]);

  const register = useCallback((name: "A" | "B", api: DeckApi | null) => {
    apis.current[name === "A" ? 0 : 1] = api;
    api?.setPhysics(physicsRef.current);
  }, []);

  const registerMixer = useCallback((api: MixerApi | null) => {
    mixerApi.current = api;
  }, []);

  const onPhysics = useCallback((physics: PhysicsConfig) => {
    physicsRef.current = physics;
    engineRef.current?.setPhysics(physics);
    for (const api of apis.current) api?.setPhysics(physics);
  }, []);

  const onMixer = useCallback((config: MixerConfig) => {
    mixerRef.current = config;
    setMixerConfig(config);
    engineRef.current?.mixer.setConfig(config);
  }, []);

  const save = useCallback(async (body: Record<string, unknown>) => {
    try {
      const response = await fetch("/lab/dj/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      setToast(response.ok ? `Saved to ${result.path}` : `Not saved: ${result.error}`);
    } catch (e) {
      setToast(`Not saved: ${(e as Error).message}`);
    }
  }, []);
  const onSavePhysics = useCallback((physics: PhysicsConfig) => save({ physics }), [save]);
  const onSaveMixer = useCallback((mixer: MixerConfig) => save({ mixer }), [save]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // one loop for everything that moves: the decks and the meters at the moment being heard, then the decks
  // against each other
  useEffect(() => {
    if (!engine) return;
    const lock = new LockDetector();
    const shown: Record<string, string> = {};
    const write = (key: string, text: string, state?: string) => {
      const el = out.current[key];
      if (!el) return;
      if (shown[key] !== text) {
        el.textContent = text;
        shown[key] = text;
      }
      if (state !== undefined && el.dataset.state !== state) el.dataset.state = state;
    };
    let lastLatency = 0;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const time = engine.heardTime();
      const [va, vb] = engine.decks.map((deck, i) => {
        const view = deck.view(time);
        apis.current[i]?.frame(view, now);
        return view;
      });
      mixerApi.current?.frame(engine.mixer.metersAt(time));
      const [ra, rb] = engine.decks.map((deck) => deck.current?.record ?? null);

      if (va?.needle && vb?.needle && ra && rb && va.sec >= 0 && vb.sec >= 0) {
        const a = { sec: va.sec, bpm: ra.bpm, firstDownbeatSec: ra.firstDownbeatSec, rate: va.rate };
        const b = { sec: vb.sec, bpm: rb.bpm, firstDownbeatSec: rb.firstDownbeatSec, rate: vb.rate };
        const phase = phaseErrorMs(a, b);
        const tempoA = effectiveBpm(ra.bpm, va.rate);
        const tempoB = effectiveBpm(rb.bpm, vb.rate);
        const ratio = tempoA > 0 ? tempoB / tempoA - 1 : 0;
        if (phase === null) write("phase", "—", "none");
        else write("phase", `${signed(phase, 1)} ms ${phase > 0 ? "B ahead" : "B behind"}`, classify(phase));
        write("tempo", `${signed(ratio * 100, 3)}%  (${signed(tempoB - tempoA, 2)} BPM)`);
        write("drift", `${signed(ratio * 60000, 0)} ms/min`);
        const beat = Math.floor(beatsAt(a.sec, a.bpm, a.firstDownbeatSec));
        const hands = apis.current.some((api) => api?.handOn());
        const { count, locked } = lock.update(beat, phase, hands);
        write("lock", locked ? "Locked" : `${count} / ${LOCK_BEATS} tight beats${hands ? " (hands on)" : ""}`, locked ? "tight" : "none");
      } else {
        lock.reset();
        write("phase", "—", "none");
        write("tempo", "—");
        write("drift", "—");
        write("lock", "both needles in the music", "none");
      }

      if (now - lastLatency > 500) {
        lastLatency = now;
        const { base, output, timestamp } = engine.latencies();
        write(
          "latency",
          `base ${(base * 1000).toFixed(1)} ms · output ${(output * 1000).toFixed(1)} ms · mixer ${(engine.mixer.latency * 1000).toFixed(1)} ms · ${timestamp ? "output timestamp" : "fallback clock"} · ${engine.context.sampleRate} Hz · ${engine.context.state}`
        );
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine]);

  // the keyboard, both decks at once
  useEffect(() => {
    if (!engine) return;
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (e.code === "KeyN" || e.code === "KeyH") {
        if (!e.repeat) {
          if (e.code === "KeyN") setEars((on) => !on);
          else setHeadphones((state) => HEADPHONES[(HEADPHONES.indexOf(state) + 1) % HEADPHONES.length]);
        }
        return;
      }
      const binding = KEYS[e.code];
      if (!binding) return;
      const [deck, action] = binding;
      e.preventDefault();
      if (action === "pfl") {
        if (!e.repeat) {
          const id = `ch${DECK_CHANNEL[deck]}.pfl` as const;
          engine.mixer.set(id, !engine.mixer.controls[id]);
        }
        return;
      }
      const api = apis.current[deck];
      if (!api) return;
      if (action === "faster" || action === "slower") {
        api.stepPitch(action === "faster" ? 1 : -1);
        return;
      }
      if (e.repeat) return;
      if (action === "run") api.toggleRun();
      else if (action === "slow") api.nudge(-1);
      else if (action === "push") api.nudge(1);
      else if (action === "hold") api.hold(true);
    };
    const up = (e: KeyboardEvent) => {
      const binding = KEYS[e.code];
      if (!binding) return;
      const [deck, action] = binding;
      const api = apis.current[deck];
      if (action === "slow" || action === "push") api?.nudge(0);
      else if (action === "hold") api?.hold(false);
    };
    const releaseAll = () => {
      for (const api of apis.current) {
        api?.nudge(0);
        api?.hold(false);
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", releaseAll);
    };
  }, [engine]);

  const readout = (key: string) => (el: HTMLElement | null) => {
    out.current[key] = el;
  };

  return (
    <main className={`bench${ears ? " bench--ears" : ""}`}>
      <header className="bench-top">
        <div>
          <h1>
            DJ engine bench{" "}
            <Link className="bench-link" href="/lab/dj/booth">
              3D booth →
            </Link>
          </h1>
          <p className="bench-sub">
            Two SL-1200MK7 decks into a WARM4. Cue B in the headphones, match it by ear with the pitch fader and the
            platter, blend it in with the channel knobs.
          </p>
        </div>
        {engine && (
          <div className="bench-top__controls">
            <div className="bench-phones" role="group" aria-label="Headphones">
              <span>
                Headphones <kbd>H</kbd>
              </span>
              {HEADPHONES.map((state) => (
                <button key={state} type="button" aria-pressed={headphones === state} onClick={() => setHeadphones(state)}>
                  {HEADPHONES_LABEL[state]}
                </button>
              ))}
            </div>
            <label className="bench-check">
              <input type="checkbox" checked={ears} onChange={(e) => setEars(e.target.checked)} />
              Hide numbers <kbd>N</kbd>
            </label>
          </div>
        )}
      </header>

      {!engine ? (
        <section className="bench-start">
          <p>
            Wear headphones if you can. The booth starts with them on one ear: deck B&apos;s cue in your left ear, the
            room (deck A) in your right.
          </p>
          <button type="button" className="bench-strong" onClick={start} disabled={starting}>
            {starting ? "Starting…" : "Start audio"}
          </button>
          {error && <p className="bench-error">{error}</p>}
        </section>
      ) : (
        <>
          <section className="bench-sync bench-num" aria-label="The two decks against each other">
            <div>
              <span>Phase, B vs A</span>
              <strong ref={readout("phase")} data-state="none" />
            </div>
            <div>
              <span>Tempo, B vs A</span>
              <strong ref={readout("tempo")} />
            </div>
            <div>
              <span>Drift</span>
              <strong ref={readout("drift")} />
            </div>
            <div>
              <span>Lock</span>
              <strong ref={readout("lock")} data-state="none" />
            </div>
          </section>
          {error && <p className="bench-error">{error}</p>}
        </>
      )}

      <div className="bench-main">
        {engine && (
          <>
            <DeckPanel name="A" deck={engine.decks[0]} records={records} physics={physicsRef.current} register={register} />
            <MixerPanel mixer={engine.mixer} config={mixerConfig} register={registerMixer} />
            <DeckPanel name="B" deck={engine.decks[1]} records={records} physics={physicsRef.current} register={register} />
          </>
        )}
        <aside className="bench-side">
          <ConfigPanel
            title="Physics"
            ranges={RANGES}
            show={PHYSICS_SHOW}
            initial={initial}
            normalize={normalizePhysics}
            onChange={onPhysics}
            onSave={onSavePhysics}
            saveLabel="save to physics.json"
          />
          <p className="bench-path">
            Saves to <code>{physicsPath}</code>
          </p>
          <ConfigPanel
            title="Mixer"
            ranges={MIXER_RANGES}
            show={MIXER_SHOW}
            initial={initialMix}
            normalize={normalizeMixer}
            onChange={onMixer}
            onSave={onSaveMixer}
            saveLabel="save to mixer.json"
          />
          <p className="bench-path">
            Saves to <code>{mixerPath}</code>
          </p>
        </aside>
        <aside className="bench-side">
          <table className="bench-help">
            <caption>Keys</caption>
            <thead>
              <tr>
                <th scope="col">A</th>
                <th scope="col">B</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {HELP.map(([a, b, what]) => (
                <tr key={what}>
                  <td>
                    <kbd>{a}</kbd>
                  </td>
                  <td>
                    <kbd>{b}</kbd>
                  </td>
                  <td>{what}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={2}>
                  <kbd>H</kbd>
                </td>
                <td>headphones: off, one ear, on</td>
              </tr>
              <tr>
                <td colSpan={2}>
                  <kbd>N</kbd>
                </td>
                <td>hide the numbers</td>
              </tr>
            </tbody>
          </table>
          <p className="bench-hint">
            On the platter: press the record to hold it, drag it to cue or scratch. Drag the dotted edge against the
            spin to slow, with it (or the label) to push. The fader: drag, Shift or a second finger for 10× finer,
            wheel and arrows 0.02%.
          </p>
          <p className="bench-hint">
            Knobs: drag up or down, Shift for fine, wheel or arrows in 1% steps, double-click for 0 dB (not the channel
            volumes). Dimmed controls are on the panel but not in the sound yet.
          </p>
          {engine && (
            <div className="bench-latency">
              <p className="bench-num" ref={readout("latency")} />
              <label className="bench-slider bench-slider--short">
                <span>Extra output delay</span>
                <input type="range" min={0} max={300} step={1} value={extraMs} onChange={(e) => setExtraMs(Number(e.target.value))} aria-label="Extra output delay, ms" />
                <output className="bench-num">{extraMs} ms</output>
              </label>
            </div>
          )}
        </aside>
      </div>

      {toast && (
        <p className="bench-toast" role="status">
          {toast}
        </p>
      )}
      <RotateHint />
    </main>
  );
}
