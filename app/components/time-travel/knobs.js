import { folder } from "leva";
import { KNOBS } from "./config";

/**
 * The knob table from config.js as leva folders, one per group, every row always present. Shared by
 * the panel on the real pages and the lab, so both tweak exactly the same config. Development only.
 */
export function knobFolders(initial, { collapsed = ["Cover", "Shutter"] } = {}) {
  const groups = {};
  for (const knob of KNOBS) {
    const row = knob.options
      ? { options: knob.options, value: initial[knob.key] }
      : typeof knob.value === "boolean"
        ? { value: initial[knob.key] }
        : { value: initial[knob.key], min: knob.min, max: knob.max, step: knob.step };
    if (knob.label) row.label = knob.label;
    (groups[knob.group] ??= {})[knob.key] = row;
  }
  return Object.fromEntries(Object.entries(groups).map(([name, rows]) => [name, folder(rows, { collapsed: collapsed.includes(name) })]));
}

const KEYS = KNOBS.map((k) => k.key);

/** Just the knobs from a leva values object (or any config), without panel-only rows like slowmo. */
export const pickKnobs = (values) => Object.fromEntries(KEYS.map((k) => [k, values[k]]));

export const SLOWMO = { options: { "1×": 1, "0.5×": 0.5, "0.25×": 0.25, "0.1×": 0.1 } };

/** Only ever picks a fresh seed. Every draw inside a variation comes from the seeded PRNG. */
export const freshSeed = () => Math.floor(Math.random() * 1_000_000);
