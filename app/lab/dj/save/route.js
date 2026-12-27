import { normalizePhysics } from "@/app/dj-ing/engine/config";
import { normalizeMixer } from "@/app/dj-ing/engine/mixer-config";
import { MANIFEST_FILE, MIXER_FILE, PHYSICS_FILE, SAVED_FILE, isDev, readJson, writeJson } from "../files";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** Writes a config file and keeps it in the lab's history. */
async function saveConfig(kind, file, value) {
  await writeJson(file, value);
  const saved = await readJson(SAVED_FILE, []);
  saved.unshift({ id: Date.now(), savedAt: new Date().toISOString(), [kind]: value });
  saved.splice(40);
  await writeJson(SAVED_FILE, saved);
  return Response.json({ path: file, [kind]: value });
}

/**
 * Dev only. `{ physics }` rewrites physics.json, `{ mixer }` rewrites mixer.json, both kept in the lab's
 * history; `{ grid: { id, bpm, firstDownbeatSec } }` corrects one record's beatgrid in the manifest.
 */
export async function POST(request) {
  if (!isDev()) return notFound();
  const body = await request.json().catch(() => null);
  if (body?.physics) return saveConfig("physics", PHYSICS_FILE, normalizePhysics(body.physics));
  if (body?.mixer) return saveConfig("mixer", MIXER_FILE, normalizeMixer(body.mixer));
  if (body?.grid) {
    const { id, bpm, firstDownbeatSec } = body.grid;
    if (!(bpm > 40 && bpm < 250) || !(firstDownbeatSec >= 0 && firstDownbeatSec < 60))
      return Response.json({ error: "Beatgrid out of range" }, { status: 400 });
    const manifest = await readJson(MANIFEST_FILE, []);
    const record = manifest.find((r) => r.id === id);
    if (!record) return Response.json({ error: `No record ${id}` }, { status: 404 });
    record.bpm = Number(bpm);
    record.firstDownbeatSec = Number(firstDownbeatSec);
    await writeJson(MANIFEST_FILE, manifest);
    return Response.json({ path: MANIFEST_FILE, record });
  }
  return Response.json({ error: "Nothing to save" }, { status: 400 });
}
