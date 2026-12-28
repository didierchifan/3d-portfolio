"use client";

import { useEffect, useRef, useState } from "react";
import type { Engine } from "@/app/dj-ing/engine/engine";
import { DISC, timeAtRadius } from "@/app/dj-ing/engine/groove";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import type { DeckController } from "@/app/dj-ing/input/deck-controller";
import { formatPitch } from "@/app/dj-ing/input/fader";
import type { BoothFrame } from "@/app/dj-ing/scene/frame";
import { guidance } from "./guidance";
import { MODE_INFO, type Mode } from "./modes";
import type { Readings } from "./readings";
import { DEFAULT_ZOOM, ZOOMS } from "./wave";
import { type Area, drawEmpty, drawOverview, drawPlayhead, drawZoomed, renderOverview } from "./wave-draw";

export type DisplayApi = { frame(): void };

type Props = {
  /** Professional never mounts it. */
  mode: Exclude<Mode, "pro">;
  engine: Engine | null;
  controllers: [DeckController, DeckController];
  frame: React.MutableRefObject<BoothFrame>;
  readings: Readings;
  /** The record on each deck (for its title); the display reads the rest from the engine each frame. */
  records: readonly [VinylRecord | null, VinylRecord | null];
  /** Hands the booth's clock this display's per-frame draw. */
  register: (api: DisplayApi | null) => void;
  /** The display's height in CSS pixels, so the camera and the other cards keep clear of it. */
  onHeight: (px: number) => void;
};

const NAME = ["A", "B"] as const;
const DPR_CAP = 2;

/** Writes text into an element only when it changed: the display redraws every frame, the DOM shouldn't. */
const write = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};
const tone = (el: HTMLElement | null, value: string) => {
  if (el && el.dataset.tone !== value) el.dataset.tone = value;
};

/**
 * The overlay's deck display. "2. Wanna be DJ": each deck's live BPM to one decimal. "3. You're not a DJ":
 * BPM to two decimals and the pitch in %, the two zoomed waveforms stacked over one playhead, each deck's
 * whole track with its position, and a line on tempo and one on phase. Everything that changes is written
 * by the booth's clock through `frame()`, after the decks have been read at the moment being heard, so the
 * waveforms sit exactly on what is heard.
 */
export default function DeckDisplay({ mode, engine, controllers, frame, readings, records, register, onHeight }: Props) {
  const info = MODE_INFO[mode];
  const full = info.waveforms;
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bpm = useRef<(HTMLElement | null)[]>([]);
  const pitch = useRef<(HTMLElement | null)[]>([]);
  const out = useRef<Record<string, HTMLElement | null>>({});
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const live = useRef({ engine, controllers, readings, frame });
  live.current = { engine, controllers, readings, frame };

  // the display's height, for the camera's framing and the cards above it
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => onHeight(el.offsetHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => {
      observer.disconnect();
      onHeight(0);
    };
  }, [onHeight]);

  // the canvas follows its box at the screen's pixel density (capped); overviews are redrawn at that size
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const overviews = useRef(new Map<string, HTMLCanvasElement>());
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
      const w = Math.round(el.clientWidth * dpr);
      const h = Math.round(el.clientHeight * dpr);
      if (w === size.current.w && h === size.current.h && dpr === size.current.dpr) return;
      el.width = w;
      el.height = h;
      size.current = { w, h, dpr };
      overviews.current.clear();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    const cache = overviews.current;
    return () => {
      observer.disconnect();
      cache.clear();
    };
  }, [full]);

  useEffect(() => {
    const draw = () => {
      const { engine, controllers, readings, frame } = live.current;
      const f = frame.current;

      for (const i of [0, 1] as const) {
        const reading = readings.decks[i];
        write(bpm.current[i], reading ? reading.bpm.toFixed(info.bpmDecimals ?? 1) : "—");
        if (info.pitchReadout) {
          const sw = controllers[i].switches;
          const text = sw.fader.reset ? `±0.00% · reset` : `${formatPitch(controllers[i].pitch)} · ±${sw.fader.range}`;
          write(pitch.current[i], text);
        }
      }

      if (info.alignment) {
        const g = guidance(readings.pair);
        const o = out.current;
        write(o.tempo, g.tempo.text);
        write(o.tempoHint, g.tempo.hint);
        tone(o.tempoRow, g.tempo.tone);
        write(o.phase, g.phase.text);
        write(o.phaseHint, g.phase.hint);
        write(o.ms, g.ms);
        tone(o.phaseRow, g.phase.tone);
        write(o.lock, g.locked ? "Locked" : "");
        write(o.count, g.locked ? "" : g.lock);
        tone(o.lockRow, g.locked ? "locked" : "idle");
      }

      const el = canvas.current;
      const ctx = el?.getContext("2d");
      if (!full || !el || !ctx || !engine) return;
      const { w, h, dpr } = size.current;
      if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);
      // rows, top to bottom: A's overview, A zoomed, B zoomed, B's overview
      const gap = Math.round(6 * dpr);
      const ov = Math.round(h * 0.1);
      const zm = Math.floor((h - 2 * ov - 2 * gap - 2 * dpr) / 2);
      const rows: { overview: Area; zoomed: Area }[] = [
        { overview: { x: 0, y: 0, w, h: ov }, zoomed: { x: 0, y: ov + gap, w, h: zm } },
        { zoomed: { x: 0, y: ov + gap + zm + 2 * dpr, w, h: zm }, overview: { x: 0, y: h - ov, w, h: ov } },
      ];
      for (const i of [0, 1] as const) {
        const current = engine.decks[i].current;
        const view = f.views[i];
        const reading = readings.decks[i];
        const row = rows[i];
        if (!current || !view?.loaded || !reading) {
          drawEmpty(ctx, row.zoomed, dpr);
          continue;
        }
        const { record, peaks, map } = current;
        const duration = peaks.frames / peaks.sampleRate;
        // needle up and the arm over the record: show where it would land
        const radius = controllers[i].armRadius;
        const hovering = !view.needle && radius <= DISC.edge;
        const landing = hovering ? timeAtRadius(map, radius) / peaks.sampleRate : null;
        const now = landing ?? view.sec;
        drawZoomed(
          ctx,
          row.zoomed,
          { peaks, grid: record, durationSec: duration, now, speed: reading.waveSpeed, dim: !view.needle },
          zoomRef.current,
          dpr
        );
        const key = `${record.id}:${w}x${ov}`;
        let image = overviews.current.get(key);
        if (!image) {
          image = renderOverview(peaks, w, ov);
          overviews.current.set(key, image);
        }
        drawOverview(ctx, row.overview, image, view.sec / duration, landing === null ? null : landing / duration, dpr);
      }
      drawPlayhead(ctx, w / 2, rows[0].zoomed.y, rows[1].zoomed.y + zm, dpr);
    };
    register({ frame: draw });
    return () => register(null);
  }, [register, full, info.alignment, info.bpmDecimals, info.pitchReadout]);

  const zoomIndex = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]);

  return (
    <section
      ref={root}
      className={`dj-display booth-card ${full ? "dj-display--full" : "dj-display--compact"}`}
      aria-label={full ? "Deck display" : "Tempo"}
    >
      <div className="dj-display__decks">
        {([0, 1] as const).map((i) => (
          <div key={i} className="dj-deck">
            <span className="dj-deck__name">{NAME[i]}</span>
            <span className="dj-deck__title">{records[i]?.title ?? "No record"}</span>
            <span className="dj-deck__bpm">
              <span
                ref={(el) => {
                  bpm.current[i] = el;
                }}
              >
                —
              </span>
              <small>BPM</small>
            </span>
            {info.pitchReadout && (
              <span
                className="dj-deck__pitch"
                ref={(el) => {
                  pitch.current[i] = el;
                }}
              />
            )}
          </div>
        ))}
      </div>

      {full && (
        <div className="dj-display__wave">
          <canvas ref={canvas} aria-hidden="true" />
        </div>
      )}

      {info.alignment && (
        <div className="dj-display__status">
          {/* each row is announced as a whole when its words change; the ms and the beat count only show */}
          <p className="dj-status" aria-live="polite" ref={(el) => void (out.current.tempoRow = el)}>
            <span className="dj-status__label">Tempo</span>
            <span ref={(el) => void (out.current.tempo = el)} />
            <span className="dj-status__hint" ref={(el) => void (out.current.tempoHint = el)} />
          </p>
          <p className="dj-status" aria-live="polite" ref={(el) => void (out.current.phaseRow = el)}>
            <span className="dj-status__label">Phase</span>
            <span ref={(el) => void (out.current.phase = el)} />
            <span className="dj-status__ms" aria-hidden="true" ref={(el) => void (out.current.ms = el)} />
            <span className="dj-status__hint" ref={(el) => void (out.current.phaseHint = el)} />
          </p>
          <p className="dj-status dj-status--lock" aria-live="polite" ref={(el) => void (out.current.lockRow = el)}>
            <span ref={(el) => void (out.current.lock = el)} />
            <span className="dj-status__hint" aria-hidden="true" ref={(el) => void (out.current.count = el)} />
          </p>
          <div className="dj-zoom" role="group" aria-label="Waveform zoom">
            <button
              type="button"
              aria-label="Zoom out"
              disabled={zoomIndex >= ZOOMS.length - 1}
              onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndex + 1)])}
            >
              −
            </button>
            <span aria-label={`${zoom} seconds across`}>{zoom} s</span>
            <button
              type="button"
              aria-label="Zoom in"
              disabled={zoomIndex <= 0}
              onClick={() => setZoom(ZOOMS[Math.max(0, zoomIndex - 1)])}
            >
              +
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
