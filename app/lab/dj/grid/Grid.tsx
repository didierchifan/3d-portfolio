"use client";

import "../bench.css";
import { useEffect, useRef, useState } from "react";
import { beatsAt } from "@/app/dj-ing/engine/beat";
import { loadPcm, loadPeaks } from "@/app/dj-ing/engine/records";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import { type Fit, type Grid as BeatGrid, WINDOW_SEC, beatTime, fitGrid, stackImage } from "@/app/dj-ing/records/beatstack";

type Props = { records: VinylRecord[]; manifestPath: string };

type Loaded = { record: VinylRecord; buffer: AudioBuffer; mono: Float32Array; sampleRate: number; decoderOffset: number };

type Playing = { source: AudioBufferSourceNode; t0: number; from: number; next: number; clicks: AudioBufferSourceNode[] };

const COLUMNS = 400;
const STACK_HEIGHT = 520;

/** A 20 ms click: high on the downbeat of each bar, lower on the other beats. */
function clickBuffer(ctx: AudioContext, hz: number): AudioBuffer {
  const length = Math.round(0.02 * ctx.sampleRate);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.sin((2 * Math.PI * hz * i) / ctx.sampleRate) * Math.exp(-i / (0.004 * ctx.sampleRate));
  return buffer;
}

const ms = (sec: number) => `${(sec * 1000).toFixed(2)} ms`;
const signedMs = (sec: number) => `${sec < 0 ? "−" : "+"}${Math.abs(sec * 1000).toFixed(2)} ms`;

/**
 * /lab/dj/grid: is a record's beatgrid right? Play it with a click on every beat of the grid (the bar's
 * first beat higher), and look at the stack: every beat's ±50 ms, one row each, top to bottom. A right
 * grid is one straight vertical line on the centre. Slanted: the bpm is off. Shifted: the first downbeat.
 */
export default function Grid({ records: initialRecords, manifestPath }: Props) {
  const [records, setRecords] = useState(initialRecords);
  const [id, setId] = useState(initialRecords[0]?.id ?? "");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  const [grid, setGrid] = useState<BeatGrid>({ bpm: initialRecords[0]?.bpm ?? 120, firstDownbeatSec: initialRecords[0]?.firstDownbeatSec ?? 0 });
  const [playing, setPlaying] = useState(false);
  const [clickLevel, setClickLevel] = useState(0.5);
  const [musicLevel, setMusicLevel] = useState(0.8);
  const [status, setStatus] = useState<string | null>(null);
  /** The last measurement and the grid it was measured against. Takes a moment, so only on request. */
  const [measured, setMeasured] = useState<{ fit: Fit | null; grid: BeatGrid } | null>(null);

  const ctxRef = useRef<{ ctx: AudioContext; music: GainNode; click: GainNode; accent: AudioBuffer; beat: AudioBuffer } | null>(null);
  const play = useRef<Playing | null>(null);
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const canvas = useRef<HTMLCanvasElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const position = useRef<HTMLParagraphElement>(null);
  const seek = useRef<HTMLInputElement>(null);

  const record = records.find((r) => r.id === id) ?? null;
  const duration = loaded ? loaded.buffer.duration : 0;

  const audio = () => {
    if (!ctxRef.current) {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      const music = new GainNode(ctx, { gain: musicLevel });
      const click = new GainNode(ctx, { gain: clickLevel });
      music.connect(ctx.destination);
      click.connect(ctx.destination);
      ctxRef.current = { ctx, music, click, accent: clickBuffer(ctx, 2000), beat: clickBuffer(ctx, 1000) };
    }
    ctxRef.current.ctx.resume();
    return ctxRef.current;
  };

  const stop = () => {
    const p = play.current;
    if (!p) return;
    p.source.onended = null;
    p.source.stop();
    for (const click of p.clicks) click.stop();
    play.current = null;
  };

  const now = () => {
    const p = play.current;
    const a = ctxRef.current;
    if (!p || !a) return Number(seek.current?.value ?? 0);
    return p.from + Math.max(0, a.ctx.currentTime - p.t0);
  };

  const start = (from: number) => {
    if (!loaded) return;
    const a = audio();
    stop();
    const source = new AudioBufferSourceNode(a.ctx, { buffer: loaded.buffer });
    source.connect(a.music);
    const t0 = a.ctx.currentTime + 0.06;
    source.start(t0, from);
    const g = gridRef.current;
    source.onended = () => {
      stop();
      setPlaying(false);
    };
    play.current = { source, t0, from, next: Math.max(0, Math.ceil(beatsAt(from, g.bpm, g.firstDownbeatSec))), clicks: [] };
    setPlaying(true);
  };

  // clicks are scheduled a little ahead, each at its exact audio time
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const p = play.current;
      const a = ctxRef.current;
      if (!p || !a) return;
      const g = gridRef.current;
      p.clicks = p.clicks.filter((c) => (c as unknown as { at: number }).at > a.ctx.currentTime - 0.1);
      for (;;) {
        const when = p.t0 + beatTime(g, p.next) - p.from;
        if (when > a.ctx.currentTime + 0.25) break;
        if (when >= a.ctx.currentTime) {
          const click = new AudioBufferSourceNode(a.ctx, { buffer: p.next % 4 === 0 ? a.accent : a.beat });
          click.connect(a.click);
          click.start(when);
          (click as unknown as { at: number }).at = when;
          p.clicks.push(click);
        }
        p.next++;
      }
    }, 25);
    return () => clearInterval(timer);
  }, [playing]);

  // a changed grid restarts the clicks from where you are
  useEffect(() => {
    if (play.current) start(now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid]);

  useEffect(() => {
    if (ctxRef.current) ctxRef.current.music.gain.value = musicLevel;
  }, [musicLevel]);
  useEffect(() => {
    if (ctxRef.current) ctxRef.current.click.gain.value = clickLevel;
  }, [clickLevel]);

  // where you are, in the readout, on the seek bar and against the stack
  useEffect(() => {
    if (!loaded) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = now();
      const g = gridRef.current;
      const beats = beatsAt(t, g.bpm, g.firstDownbeatSec);
      if (position.current)
        position.current.textContent = `${t.toFixed(2)} s · ${beats < 0 ? "before the first downbeat" : `bar ${Math.floor(beats / 4) + 1}, beat ${Math.floor(beats % 4) + 1}`}`;
      if (play.current && seek.current) seek.current.value = String(t);
      const rows = canvas.current?.height ?? 1;
      if (marker.current) marker.current.style.transform = `translateY(${(Math.max(0, Math.round(beats)) / rows) * STACK_HEIGHT}px)`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  useEffect(() => () => {
    stop();
    ctxRef.current?.ctx.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    if (!record) return;
    const a = audio();
    stop();
    setPlaying(false);
    setLoading(true);
    setStatus(null);
    try {
      const peaks = await loadPeaks(record.peaksSrc);
      const { pcm, frames, sampleRate, decoderOffset } = await loadPcm(record.audioSrc, peaks);
      const buffer = a.ctx.createBuffer(2, frames, sampleRate);
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      const mono = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        left[i] = pcm[2 * i] / 32768;
        right[i] = pcm[2 * i + 1] / 32768;
        mono[i] = (left[i] + right[i]) / 2;
      }
      const start = { bpm: record.bpm, firstDownbeatSec: record.firstDownbeatSec };
      setLoaded({ record, buffer, mono, sampleRate, decoderOffset });
      setGrid(start);
      setMeasured({ fit: fitGrid(mono, sampleRate, start), grid: start });
    } catch (e) {
      setStatus(`Failed: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  const measure = () => loaded && setMeasured({ fit: fitGrid(loaded.mono, loaded.sampleRate, grid), grid });
  const fit = measured?.fit ?? null;
  const stale = measured && (measured.grid.bpm !== grid.bpm || measured.grid.firstDownbeatSec !== grid.firstDownbeatSec);

  // the stack
  useEffect(() => {
    const el = canvas.current;
    if (!el || !loaded) return;
    const { rows } = stackImage(loaded.mono, loaded.sampleRate, grid, COLUMNS);
    el.width = COLUMNS;
    el.height = Math.max(1, rows.length);
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(COLUMNS, el.height);
    rows.forEach((row, y) => {
      for (let x = 0; x < COLUMNS; x++) {
        const v = Math.pow(row[x], 0.7) * 255;
        const i = (y * COLUMNS + x) * 4;
        image.data[i] = v;
        image.data[i + 1] = v;
        image.data[i + 2] = v * 0.95;
        image.data[i + 3] = 255;
      }
    });
    ctx.putImageData(image, 0, 0);
    const at = (sec: number) => ((sec + WINDOW_SEC) / (2 * WINDOW_SEC)) * COLUMNS;
    const line = (sec: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(at(sec)) - 0.5, 0, 1, el.height);
    };
    for (const s of [-0.025, 0.025]) line(s, "rgba(242,193,78,0.35)");
    for (const s of [-0.01, 0.01]) line(s, "rgba(111,220,140,0.45)");
    line(0, "rgba(249,115,22,0.9)");
    // a tick every 16 bars
    ctx.fillStyle = "#e8e6e1";
    for (let y = 0; y < el.height; y += 64) ctx.fillRect(0, y, 8, 1);
  }, [loaded, grid]);

  const save = async () => {
    if (!loaded) return;
    try {
      const response = await fetch("/lab/dj/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grid: { id: loaded.record.id, ...grid } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setRecords((list) => list.map((r) => (r.id === result.record.id ? result.record : r)));
      setStatus(`Saved ${loaded.record.title} to ${result.path}`);
    } catch (e) {
      setStatus(`Not saved: ${(e as Error).message}`);
    }
  };

  const nudgeBpm = (delta: number) => setGrid((g) => ({ ...g, bpm: Math.round((g.bpm + delta) * 10000) / 10000 }));
  const nudgeFirst = (deltaMs: number) =>
    setGrid((g) => ({ ...g, firstDownbeatSec: Math.max(0, Math.round((g.firstDownbeatSec + deltaMs / 1000) * 100000) / 100000) }));
  const changed = loaded && (grid.bpm !== loaded.record.bpm || grid.firstDownbeatSec !== loaded.record.firstDownbeatSec);
  const saved = records.find((r) => r.id === loaded?.record.id);

  return (
    <main className="bench">
      <header className="bench-top">
        <div>
          <h1>Beatgrid check</h1>
          <p className="bench-sub">A click on every beat of the grid over the music, and every beat stacked. Saves to {manifestPath}.</p>
        </div>
      </header>

      <div className="bench-main">
        <section className="bench-deck grid-controls">
          <div className="bench-row">
            <select value={id} onChange={(e) => setId(e.target.value)} aria-label="Record">
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
            <button type="button" className="bench-strong" onClick={load} disabled={loading || !record}>
              {loading ? "Loading…" : loaded?.record.id === id ? "Reload" : "Load"}
            </button>
          </div>

          {loaded && (
            <>
              <div className="bench-row">
                <button type="button" className="bench-strong" onClick={() => (playing ? (stop(), setPlaying(false)) : start(now()))}>
                  {playing ? "Stop" : "Play"}
                </button>
                <button type="button" onClick={() => start(Math.max(0, grid.firstDownbeatSec - 1))}>
                  Start
                </button>
                <button type="button" onClick={() => start(duration / 2)}>
                  Middle
                </button>
                <button type="button" onClick={() => start(Math.max(0, duration - 40))}>
                  End
                </button>
              </div>
              <label className="bench-slider">
                <span>Seek</span>
                <input
                  ref={seek}
                  type="range"
                  min={0}
                  max={duration}
                  step={0.01}
                  defaultValue={0}
                  onChange={(e) => play.current && start(Number(e.target.value))}
                  aria-label="Position in the track"
                />
              </label>
              <p className="bench-num" ref={position} />

              <fieldset className="grid-field">
                <legend>BPM</legend>
                <input
                  type="number"
                  step={0.001}
                  value={grid.bpm}
                  onChange={(e) => Number(e.target.value) > 0 && setGrid((g) => ({ ...g, bpm: Number(e.target.value) }))}
                  aria-label="BPM"
                />
                <div className="bench-row">
                  {[-0.1, -0.01, -0.001, 0.001, 0.01, 0.1].map((d) => (
                    <button key={d} type="button" onClick={() => nudgeBpm(d)}>
                      {d > 0 ? "+" : "−"}
                      {Math.abs(d)}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="grid-field">
                <legend>First downbeat</legend>
                <input
                  type="number"
                  step={0.1}
                  value={Math.round(grid.firstDownbeatSec * 100000) / 100}
                  onChange={(e) => Number(e.target.value) >= 0 && setGrid((g) => ({ ...g, firstDownbeatSec: Number(e.target.value) / 1000 }))}
                  aria-label="First downbeat, ms"
                />
                <span className="bench-hint">ms</span>
                <div className="bench-row">
                  {[-10, -1, -0.1, 0.1, 1, 10].map((d) => (
                    <button key={d} type="button" onClick={() => nudgeFirst(d)}>
                      {d > 0 ? "+" : "−"}
                      {Math.abs(d)}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="bench-row">
                <label className="bench-slider">
                  <span>Click</span>
                  <input type="range" min={0} max={1} step={0.01} value={clickLevel} onChange={(e) => setClickLevel(Number(e.target.value))} aria-label="Click level" />
                </label>
                <label className="bench-slider">
                  <span>Music</span>
                  <input type="range" min={0} max={1} step={0.01} value={musicLevel} onChange={(e) => setMusicLevel(Number(e.target.value))} aria-label="Music level" />
                </label>
              </div>

              <div className="grid-fit bench-num" aria-live="polite">
                {fit ? (
                  <>
                    <p>
                      Measured on {fit.used} of {fit.total} downbeats (the others had no clear kick). Spread {fit.rmsMs.toFixed(2)} ms.
                    </p>
                    <p>
                      Against {measured?.grid.bpm} BPM from {ms(measured?.grid.firstDownbeatSec ?? 0)}: the kicks start {signedMs(fit.offset)} from the grid at
                      the first beat, {signedMs(fit.offset + fit.slope * (4 * fit.total - 4))} at the last downbeat (+ is late).
                    </p>
                    <p>
                      Suggests <strong>{fit.suggested.bpm} BPM</strong>, first downbeat <strong>{ms(fit.suggested.firstDownbeatSec)}</strong>.
                    </p>
                  </>
                ) : (
                  <p>{measured ? "Too few clear kicks to measure. Trust your ears and the stack." : "Not measured yet."}</p>
                )}
                <div className="bench-row">
                  <button type="button" onClick={measure}>
                    {stale ? "Measure this grid" : "Measure again"}
                  </button>
                  {fit && (
                    <button type="button" onClick={() => setGrid(fit.suggested)}>
                      Use the suggestion
                    </button>
                  )}
                </div>
              </div>

              <div className="bench-row">
                <button type="button" className="bench-strong" onClick={save} disabled={!changed && saved?.bpm === grid.bpm && saved?.firstDownbeatSec === grid.firstDownbeatSec}>
                  Save grid
                </button>
                <button type="button" onClick={() => saved && setGrid({ bpm: saved.bpm, firstDownbeatSec: saved.firstDownbeatSec })}>
                  Back to saved
                </button>
              </div>
              <p className="bench-hint">Decoder offset corrected on load: {loaded.decoderOffset} samples.</p>
            </>
          )}
          {status && (
            <p className="bench-hint" role="status">
              {status}
            </p>
          )}
        </section>

        {loaded && (
          <figure className="grid-stack">
            <div className="grid-stack__frame" style={{ height: STACK_HEIGHT }}>
              <canvas ref={canvas} style={{ width: COLUMNS, height: STACK_HEIGHT }} aria-label="Every beat of the track stacked: a right grid is a straight line on the centre" />
              <div ref={marker} className="grid-stack__marker" />
            </div>
            <figcaption className="bench-hint">
              −50 ms ← beat → +50 ms. Top: the first beat; bottom: the last. Green lines ±10 ms, yellow ±25 ms. Ticks every 16 bars.
            </figcaption>
          </figure>
        )}
      </div>
    </main>
  );
}
