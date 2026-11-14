import { normalizeConfig } from "@/app/components/time-travel/config";
import { CONFIG_FILE, SAVED_FILE, isDev, readJson, writeJson } from "../files";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** The saved variations, newest first. Dev only. */
export async function GET() {
  if (!isDev()) return notFound();
  return Response.json(await readJson(SAVED_FILE, []));
}

/** Writes the config production imports, and keeps it in the lab's history. Dev only. */
export async function POST(request) {
  if (!isDev()) return notFound();
  const body = await request.json().catch(() => null);
  if (!body?.config) return Response.json({ error: "Missing config" }, { status: 400 });
  const config = normalizeConfig(body.config);
  await writeJson(CONFIG_FILE, config);
  const saved = await readJson(SAVED_FILE, []);
  saved.unshift({ id: Date.now(), savedAt: new Date().toISOString(), config });
  saved.splice(40);
  await writeJson(SAVED_FILE, saved);
  return Response.json({ path: CONFIG_FILE, config, saved });
}
