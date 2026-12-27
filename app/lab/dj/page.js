import { notFound } from "next/navigation";
import { MANIFEST_FILE, MIXER_FILE, PHYSICS_FILE, isDev, readJson } from "./files";
import BenchClient from "./BenchClient";

export const dynamic = "force-dynamic";

// Outside development the lab is the site's not-found page, like the other labs.
export async function generateMetadata() {
  if (!isDev()) notFound();
  return { title: "DJ engine bench", robots: { index: false, follow: false } };
}

/**
 * Phases 1–2 of the booth: the decks and the mixer with plain controls, to beatmatch by ear before any 3D
 * exists. The physics and mixer knobs save to physics.json and mixer.json, which the booth imports. Dev
 * only.
 */
export default async function DjLab() {
  if (!isDev()) notFound();
  // Read from disk, not imported: saving rewrites these files, and an import would hot-reload the page
  // (and its audio) under you.
  const [physics, mixer, records] = await Promise.all([
    readJson(PHYSICS_FILE, {}),
    readJson(MIXER_FILE, {}),
    readJson(MANIFEST_FILE, []),
  ]);
  return (
    <BenchClient
      initialPhysics={physics}
      initialMixer={mixer}
      records={records}
      physicsPath={PHYSICS_FILE}
      mixerPath={MIXER_FILE}
    />
  );
}
