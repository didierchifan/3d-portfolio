import { normalizeLook } from "@/app/isometric-room/darts/look";
import { LOOK_FILE, SAVED_FILE, isDev, readJson, writeJson } from "../files";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** The saved looks, newest first. Dev only. */
export async function GET() {
  if (!isDev()) return notFound();
  return Response.json(await readJson(SAVED_FILE, []));
}

/** Writes the look production imports, and keeps it in the lab's history. Dev only. */
export async function POST(request) {
  if (!isDev()) return notFound();
  const body = await request.json().catch(() => null);
  if (!body?.look) return Response.json({ error: "Missing look" }, { status: 400 });
  const look = normalizeLook(body.look);
  await writeJson(LOOK_FILE, look);
  const saved = await readJson(SAVED_FILE, []);
  saved.unshift({ id: Date.now(), savedAt: new Date().toISOString(), look });
  saved.splice(40);
  await writeJson(SAVED_FILE, saved);
  return Response.json({ path: LOOK_FILE, look, saved });
}
