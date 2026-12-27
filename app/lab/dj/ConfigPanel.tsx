"use client";

import { LevaPanel, button, folder, useControls, useCreateStore } from "leva";
import { useEffect, useMemo, useRef } from "react";
import type { Ranges } from "@/app/dj-ing/engine/config";

/** How a value shows on its knob. Leva prints two decimals at most, so short times show in ms, fractions in %. */
export type Show = { label: string; scale: number; step: number };

type Props<T> = {
  title: string;
  ranges: Ranges<T>;
  show: Record<string, Show>;
  initial: T;
  normalize: (raw: unknown) => T;
  onChange: (value: T) => void;
  onSave: (value: T) => void;
  saveLabel: string;
};

/** Undoes the display scale without float dust (0.008 shown as 8 comes back as 0.008, not 0.0080000001). */
const unscale = (value: number, scale: number) => Number((value / scale).toPrecision(10));

/**
 * A two-level JSON config (physics.json, mixer.json) on leva knobs, one folder per group. Every change goes
 * out at once; Save writes the file the booth imports. Keys must be unique across groups: leva returns
 * values by leaf key.
 */
export default function ConfigPanel<T>({ title, ranges, show, initial, normalize, onChange, onSave, saveLabel }: Props<T>) {
  const store = useCreateStore();
  const handlers = useRef({ onChange, onSave });
  handlers.current = { onChange, onSave };
  const latest = useRef(initial);
  const groups = ranges as unknown as Record<string, Record<string, readonly [number, number]>>;
  const look = (key: string) => show[key] ?? { label: key, scale: 1, step: 0.001 };

  const [values] = useControls(
    () => {
      const schema: Record<string, unknown> = {};
      const start = initial as unknown as Record<string, Record<string, number>>;
      for (const [group, keys] of Object.entries(groups)) {
        const rows: Record<string, unknown> = {};
        for (const [key, [min, max]] of Object.entries(keys)) {
          const { label, scale, step } = look(key);
          rows[key] = { value: start[group][key] * scale, min: min * scale, max: max * scale, step, label };
        }
        schema[group] = folder(rows as never);
      }
      schema[saveLabel] = button(() => handlers.current.onSave(latest.current));
      return schema as never;
    },
    { store }
  ) as unknown as [Record<string, number>];

  const value = useMemo(() => {
    const groupOf: Record<string, string> = {};
    for (const [group, keys] of Object.entries(groups)) for (const key of Object.keys(keys)) groupOf[key] = group;
    const raw: Record<string, Record<string, number>> = {};
    for (const [key, v] of Object.entries(values)) {
      const group = groupOf[key];
      if (group) (raw[group] ??= {})[key] = unscale(v, look(key).scale);
    }
    return normalize(raw);
    // `groups`, `look` and `normalize` are fixed for the panel's life
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values]);
  latest.current = value;

  useEffect(() => handlers.current.onChange(value), [value]);

  return (
    <div className="bench-leva">
      <LevaPanel store={store} fill flat titleBar={{ title, filter: false, drag: false }} />
    </div>
  );
}
