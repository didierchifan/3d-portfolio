"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MODES, SEATS, modeLabel } from "./game";
import { startAudio } from "./sound";
import { VARIANTS, VARIANT_IDS } from "./variants";

/** three.js and the model load with the scene, never with the page shell. */
const Scene = dynamic(() => import("./Scene"), { ssr: false });

const DEG = Math.PI / 180;
/** Rounded, so the server's and the browser's last digits never disagree at hydration. */
const r2 = (v) => Math.round(v * 100) / 100;
/** A corner of the plan's hexagon: corner j sits between seat j and seat j + 1. */
const corner = (j, r) => [r2(r * Math.cos((j * 60 - 60) * DEG)), r2(r * Math.sin((j * 60 - 60) * DEG))];
const pts = (list) => list.map((p) => p.join(",")).join(" ");

/** The table in plan, as the project draws it: six triangles, the nets between them. */
function Hexagon({ variant, r }) {
  const v = VARIANTS[variant];
  return (
    <>
      {SEATS.map((s, k) => (
        <polygon key={k} points={pts([[0, 0], corner(k - 1, r), corner(k, r)])} fill={v.faces[k]} />
      ))}
      {SEATS.map((s, k) => {
        const [x, y] = corner(k, r);
        return <line key={k} x1="0" y1="0" x2={x} y2={y} stroke={v.netSides === "face" ? v.netTop : v.net} strokeWidth="0.9" />;
      })}
    </>
  );
}

/** One way to play, in plan: who plays (a paddle at their edge) and who serves (a ball beside them). */
function ModeGlyph({ mode, variant }) {
  const v = VARIANTS[variant];
  return (
    <svg className="pp-glyph" viewBox="-21 -21 42 42" aria-hidden="true">
      <Hexagon variant={variant} r={11} />
      {mode.seats.map((k) => {
        const s = SEATS[k];
        const d = 16;
        const serves = mode.serve.includes(k);
        return (
          <g key={k}>
            <circle cx={r2(s.nx * d)} cy={r2(s.nz * d)} r="3.1" fill={v.blade} />
            {serves && <circle cx={r2(s.nx * d + s.tx * 4.6)} cy={r2(s.nz * d + s.tz * 4.6)} r="1.5" fill={v.ball} />}
          </g>
        );
      })}
    </svg>
  );
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const ICONS = {
  pause: <path d="M6 4v8M10 4v8" />,
  play: <path d="M5.5 3.8v8.4L12 8z" fill="currentColor" />,
  soundOn: (
    <>
      <path d="M3 6.2h2.2L8.4 3.5v9L5.2 9.8H3z" />
      <path d="M10.6 5.6a3.4 3.4 0 0 1 0 4.8M12.4 3.9a5.8 5.8 0 0 1 0 8.2" />
    </>
  ),
  soundOff: (
    <>
      <path d="M3 6.2h2.2L8.4 3.5v9L5.2 9.8H3z" />
      <path d="m10.8 6.2 3 3.6M13.8 6.2l-3 3.6" />
    </>
  ),
};

function Icon({ name }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

/**
 * /ping-pong-6: PingPong+6, a ping-pong table for two to six players, playing itself. The paddles run every
 * way to play the project draws, one after another; the table comes in both of its built colors.
 */
export default function PingPong() {
  const [mode, setMode] = useState(0);
  const [variant, setVariant] = useState("original");
  // A fresh object each press, so pressing the current view again turns the table back to it.
  const [view, setView] = useState({ name: "axo" });
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(false);
  // Known only in the browser; the scene waits for it. Reduced motion starts paused, with no entrance.
  const [reduced, setReduced] = useState(null);
  const stage = useRef(null);
  const progress = useRef(null);
  const hits = useRef(null);

  useEffect(() => {
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReduced(quiet);
    if (quiet) setPaused(true);
  }, []);

  const advance = useCallback(() => setMode((m) => (m + 1) % MODES.length), []);
  const toggleSound = () => {
    if (!sound && !startAudio()) return;
    setSound(!sound);
  };

  const shown = VARIANTS[variant];
  const current = MODES[mode];

  return (
    <div className="pp" data-variant={variant}>
      <div className="pp-canvas">{reduced !== null && <Scene {...{ mode, variant, view, paused, sound, reduced, stage, progress, hits }} onAdvance={advance} />}</div>
      <div ref={stage} className="pp-stage" aria-hidden="true" />
      <div className="pp-fade" aria-hidden="true" />

      <header className="pp-top">
        <div className="pp-intro">
          <div className="pp-crumbs">
            <Link href="/" className="pp-back">
              <Chevron />
              <span>Home</span>
            </Link>
            <span className="pp-sep" aria-hidden="true">
              /
            </span>
            <h1 className="pp-heading">PingPong+6</h1>
          </div>
          <p className="pp-meta">
            <span className="pp-meta__line">Six equilateral triangles, two to six players, as many balls as they like.</span>{" "}
            <span className="pp-meta__line">Winning project of the Romanian Design Week design competition.</span>{" "}
            <a href={shown.href} target="_blank" rel="noopener noreferrer" className="pp-link">
              punctoranj.ro <span aria-hidden="true">↗</span>
            </a>
          </p>
        </div>

        <div className="pp-variants" role="group" aria-label="Table colors">
          {VARIANT_IDS.map((id) => (
            <button key={id} type="button" className="pp-variant" aria-pressed={variant === id} onClick={() => setVariant(id)}>
              <svg className="pp-swatch" viewBox="-12 -12 24 24" aria-hidden="true">
                <Hexagon variant={id} r={11} />
              </svg>
              <span className="pp-variant__text">
                <span className="pp-variant__name">{VARIANTS[id].name}</span>
                <span className="pp-variant__caption">{VARIANTS[id].caption}</span>
              </span>
            </button>
          ))}
        </div>
      </header>

      <p className="pp-sr">
        A 3D model of the table, playing itself: paddles at each player&apos;s edge rally in the selected way to play. Drag to turn the table.
      </p>

      <div className="pp-dock">
        <div className="pp-play">
          <p className="pp-now">
            <span>{modeLabel(current)}</span>
            <span ref={hits} className="pp-hits" aria-hidden="true" />
          </p>
          <div className="pp-row">
            <div className="pp-modes" role="group" aria-label="Ways to play">
              {MODES.map((m, i) => (
                <button key={m.id} type="button" className="pp-mode" aria-pressed={i === mode} aria-label={modeLabel(m)} title={modeLabel(m)} onClick={() => setMode(i)}>
                  <ModeGlyph mode={m} variant={variant} />
                  {i === mode && <span ref={progress} className="pp-mode__progress" data-on={!paused ? "" : undefined} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pp-tools">
          <span className="pp-hint" aria-hidden="true">
            Drag to turn
          </span>
          <div className="pp-views" role="group" aria-label="View">
            <button type="button" className="pp-tool" aria-pressed={view.name === "axo"} onClick={() => setView({ name: "axo" })}>
              Axonometric
            </button>
            <button type="button" className="pp-tool" aria-pressed={view.name === "plan"} onClick={() => setView({ name: "plan" })}>
              Plan
            </button>
          </div>
          <div className="pp-buttons">
            <button type="button" className="pp-tool pp-icon" aria-label={paused ? "Play" : "Pause"} title={paused ? "Play" : "Pause"} onClick={() => setPaused(!paused)}>
              <Icon name={paused ? "play" : "pause"} />
            </button>
            <button type="button" className="pp-tool pp-icon" aria-pressed={sound} aria-label="Sound" title={sound ? "Sound off" : "Sound on"} onClick={toggleSound}>
              <Icon name={sound ? "soundOn" : "soundOff"} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
