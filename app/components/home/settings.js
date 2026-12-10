// What the homepage's settings are made of, shared by the page (Home.jsx) and its panel (Tweaks.jsx).
// Kept out of Home.jsx so that file exports only its component: saving config.json then hot-reloads
// /controls in place instead of reloading the page.
import { defaultsOf } from "./travel";
import spotlight from "./variants/spotlight";
import wake from "./variants/wake";
import tiles from "./variants/tiles";
import lens from "./variants/lens";

/** The pointer models. config.json names the one in use; /controls can switch between them. */
export const VARIANTS = [spotlight, wake, tiles, lens];

/** Codrops' per-shape palettes; squares take the site's own orange on its ink. config.json's own win. */
export const PRESETS = {
  square: { ink: "#f97316", background: "#181818" },
  circle: { ink: "#55ffa7", background: "#001d1d" },
  triangle: { ink: "#5ab0ff", background: "#0d1021" },
  diamond: { ink: "#f6cf3e", background: "#080603" },
};

/** The field's look before config.json says otherwise. */
export const DEFAULT_LOOK = { shape: "triangle", ...PRESETS.triangle, seed: 1, pixelSize: 4, snap: true, level: -0.65, drift: 0.05 };
/** The keys of a look, as a schema for pick(). */
export const LOOK_KEYS = Object.fromEntries(Object.keys(DEFAULT_LOOK).map((k) => [k, 1]));

/** The entries of `values` that `schema` has a knob for. */
export const pick = (values, schema) =>
  Object.fromEntries(Object.keys(schema).filter((k) => k in (values ?? {})).map((k) => [k, values[k]]));

/** A knob folder's values: the schema's defaults, then whatever was saved. */
export const fill = (schema, saved) => ({ ...defaultsOf(schema), ...pick(saved, schema) });
