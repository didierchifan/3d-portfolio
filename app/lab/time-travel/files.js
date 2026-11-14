import fs from "node:fs/promises";
import path from "node:path";

/** The file production imports. Saving in the lab rewrites it: saving is shipping. */
export const CONFIG_FILE = "app/components/time-travel/travel.config.json";
/** The lab's history of saved variations (untracked). */
export const SAVED_FILE = "app/lab/time-travel/saved.json";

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
