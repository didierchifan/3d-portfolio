/**
 * The crate. Entries live in manifest.json so the beatgrid checker (/lab/dj/grid) can correct bpm and
 * firstDownbeatSec in place; the placeholders are written by scripts/dj/generate-tracks.ts.
 */

import type { VinylRecord } from "../engine/types.ts";
import data from "./manifest.json";

export type { VinylRecord };

export const RECORDS = data as VinylRecord[];

export const recordById = (id: string) => RECORDS.find((record) => record.id === id) ?? null;
