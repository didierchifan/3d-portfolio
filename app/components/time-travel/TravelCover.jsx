"use client";

import { forwardRef } from "react";
import { reelGeometry } from "./config";
import { startOf } from "./stations";

/** Under the year: how far the trip went, then the destination's title. */
function Caption({ to, s, n }) {
  const span = `${n} ${n === 1 ? "year" : "years"}`;
  return (
    <div className="tt-caption">
      <p className="tt-caption__kicker" data-tt-kicker>
        {s > 0 ? `← ${span} back` : `${span} forward →`}
      </p>
      <p className="tt-caption__title" data-tt-title>
        {to.title}
      </p>
    </div>
  );
}

/**
 * The year as one cell per character. With `from`, a character that changes holds both glyphs stacked
 * in its cell, so the old one can drop out while the new one stretches up in the same place. A range
 * ("2019–2022") is the same numeral, set smaller so it keeps a year's width on screen.
 */
function Numeral({ from, to }) {
  const before = String(from ?? to);
  const after = String(to);
  const scale = Math.min(1, 4.6 / after.length);
  return (
    <div className="tt-numeral" data-tt-numeral style={scale < 1 ? { fontSize: `calc(var(--tt-size) * ${scale.toFixed(3)})` } : undefined}>
      {[...after].map((digit, i) => (
        <span key={i} className="tt-digit" data-tt-digit>
          {from != null && before[i] !== digit ? (
            <>
              <span data-tt-old>{before[i]}</span>
              <span data-tt-new>{digit}</span>
            </>
          ) : (
            <span>{digit}</span>
          )}
        </span>
      ))}
    </div>
  );
}

/** Whether a year on the reel belongs to the destination: its own year, or any year of its range. */
const within = (to, year) => (to.range ? year >= to.range[0] && year <= to.range[1] : year === to.year);

/** A giant copy of the time axis. The years slide under the needle; the passing ones are hollow. */
function Reel({ config, from, to, width, s, n }) {
  const geo = reelGeometry(config, from, to, width);
  const tick = config.reelTicks ? geo.Y / config.reelTicks : 0;
  const phase = tick ? ((Math.ceil(geo.a) - geo.a) * geo.Y) % tick : 0;
  return (
    <>
      <div className="tt-clip" data-tt-clip>
        <div
          className="tt-track"
          data-tt-track
          data-ticks={tick ? "" : undefined}
          style={{ width: geo.trackWidth, "--tt-tick": `${tick}px`, "--tt-phase": `${phase}px` }}
        >
          {geo.years.map((year) => (
            <div key={year} className="tt-mark" style={{ left: (year - geo.a) * geo.Y }}>
              <span className="tt-mark__line" />
              <span className="tt-num" data-tt-num data-hollow={(config.hollowPassing && !within(to, year)) || undefined}>
                {year}
              </span>
            </div>
          ))}
        </div>
        <span className="tt-needle" data-tt-needle />
        <Caption to={to} s={s} n={n} />
      </div>
      <span className="tt-edge" data-tt-edge />
    </>
  );
}

function Shutter({ config, to, s, n }) {
  const count = config.shutterSlices;
  return (
    <>
      <div className="tt-slices">
        {Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            className="tt-slice"
            data-tt-slice
            style={{ left: `${(i * 100) / count}%`, width: `calc(${100 / count}% + 1px)` }}
          />
        ))}
      </div>
      <div className="tt-stage">
        <span className="tt-needle" data-tt-needle />
        <Numeral to={to.label} />
        <Caption to={to} s={s} n={n} />
      </div>
    </>
  );
}

function Push({ from, to, s, n }) {
  return (
    <div className="tt-panel" data-tt-panel>
      <span className="tt-needle" data-tt-needle />
      <Numeral from={from.label} to={to.label} />
      <Caption to={to} s={s} n={n} />
    </div>
  );
}

/** The layer that carries the screen from one era to the next. Mounted per trip; the engine animates it. */
const TravelCover = forwardRef(function TravelCover({ trip, config }, ref) {
  const { from, to, width } = trip;
  const s = to.year < from.year ? 1 : -1;
  // Eras are dated from their start: 2018 to 2019–2022 is a year, 2022 back to it three.
  const n = Math.abs(startOf(to) - startOf(from));
  const tone = config.coverTone === "destination" ? to.tone : config.coverTone;
  const style = { "--tt-type": config.typeSize };
  if (config.mode === "reel") style["--tt-ppy"] = `${reelGeometry(config, from, to, width).Y}px`;
  const props = { config, from, to, width, s, n };
  return (
    <div
      ref={ref}
      className="tt-cover"
      data-mode={config.mode}
      data-tone={tone}
      data-dir={s > 0 ? "back" : "forward"}
      data-edge={config.edgeAccent ? "" : undefined}
      style={style}
      aria-hidden="true"
    >
      {config.mode === "reel" ? <Reel {...props} /> : config.mode === "shutter" ? <Shutter {...props} /> : <Push {...props} />}
    </div>
  );
});

export default TravelCover;
