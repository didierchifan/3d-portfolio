import fs from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

/** The config the homepage imports. Saving at /controls rewrites it: saving is shipping. */
const CONFIG_FILE = "app/components/home/config.json";
/** The history of saved configs, newest first (the list down the left of /controls). */
const SAVED_FILE = "app/components/home/saved.json";

const resolve = (file) => path.join(process.cwd(), file);
const isDev = () => process.env.NODE_ENV === "development";
const notFound = () => new Response("Not found", { status: 404 });

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(resolve(file), "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(file, data) {
  await fs.writeFile(resolve(file), `${JSON.stringify(data, null, 2)}\n`);
}

/** The saved configs, newest first. Dev only. */
export async function GET() {
  if (!isDev()) return notFound();
  return Response.json(await readJson(SAVED_FILE, []));
}

/** Writes the config the homepage imports, and keeps it in the history. Dev only. */
export async function POST(request) {
  if (!isDev()) return notFound();
  const body = await request.json().catch(() => null);
  if (!body?.config) return Response.json({ error: "Missing config" }, { status: 400 });
  await writeJson(CONFIG_FILE, body.config);
  const saved = await readJson(SAVED_FILE, []);
  saved.unshift({ id: Date.now(), savedAt: new Date().toISOString(), config: body.config });
  saved.splice(40);
  await writeJson(SAVED_FILE, saved);
  return Response.json({ path: CONFIG_FILE, saved });
}
