"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import { ledsLit } from "@/app/dj-ing/engine/mixer-controls";

export type LedsApi = { set: (db: number) => void };

type Props = {
  /** Each LED's threshold, bottom to top (dBV). */
  scale: readonly number[];
  /** Print the scale beside the column, as on the panel. */
  ticks?: boolean;
};

/**
 * A column of LEDs, lit from the bottom up to the level. Written straight into the DOM, once per frame at
 * most and only when the count of lit LEDs changes. The scale is printed hardware, so it stays in ear mode.
 */
const Leds = forwardRef<LedsApi, Props>(function Leds({ scale, ticks = false }, ref) {
  const lights = useRef<(HTMLSpanElement | null)[]>([]);
  const lit = useRef(-1);

  useImperativeHandle(
    ref,
    () => ({
      set(db) {
        const count = ledsLit(db, scale);
        if (count === lit.current) return;
        lit.current = count;
        lights.current.forEach((el, i) => {
          if (el) el.dataset.on = i < count ? "1" : "0";
        });
      },
    }),
    [scale]
  );

  return (
    <div className="mx-leds" aria-hidden="true">
      <div className="mx-leds__column">
        {scale.map((db, i) => (
          <span
            key={db}
            ref={(el) => {
              lights.current[i] = el;
            }}
            className="mx-led"
            data-on="0"
            data-tone={db > 4 ? "red" : db > 0 ? "amber" : "green"}
          />
        ))}
      </div>
      {ticks && (
        <div className="mx-leds__ticks">
          {scale.map((db) => (
            <span key={db}>{db > 0 ? `+${db}` : db < 0 ? `−${-db}` : "0"}</span>
          ))}
        </div>
      )}
    </div>
  );
});

export default Leds;
