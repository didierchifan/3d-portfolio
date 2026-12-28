import fs from "node:fs/promises";
import path from "node:path";

/** The files production imports. Saving in the lab rewrites them: saving is shipping. */
export const PHYSICS_FILE = "app/dj-ing/engine/physics.json";
export const MIXER_FILE = "app/dj-ing/engine/mixer.json";
export const MANIFEST_FILE = "app/dj-ing/records/manifest.json";
/** The lab's history of saved physics and mixer settings (untracked). */
export const SAVED_FILE = "app/lab/dj/saved.json";

const resolve = (file) => path.join(process.cwd(), file);

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(resolve(file), "utf8"));
  } catch {
    return fallback;
  }
}

export async function writeJson(file, data) {
  await fs.writeFile(resolve(file), `${JSON.stringify(data, null, 2)}\n`);
}

export const isDev = () => process.env.NODE_ENV === "development";
