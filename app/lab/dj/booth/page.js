import { notFound } from "next/navigation";
import { MANIFEST_FILE, MIXER_FILE, PHYSICS_FILE, isDev, readJson } from "../files";
import BoothClient from "./BoothClient";

export const dynamic = "force-dynamic";

// Outside development the lab is the site's not-found page, like the other labs.
export async function generateMetadata() {
  if (!isDev()) notFound();
  return { title: "DJ booth (lab)", robots: { index: false, follow: false } };
}

/**
 * Phase 3 of the booth: the turntables in 3D, wired to the same engine as the bench, with the mixer's
 * HTML panel beside them until the 3D mixer (phase 4). Dev only.
 */
export default async function DjBoothLab() {
  if (!isDev()) notFound();
  // read from disk, not imported: saving rewrites them, and an import would hot-reload the page under you
  const [physics, mixer, records] = await Promise.all([
    readJson(PHYSICS_FILE, {}),
    readJson(MIXER_FILE, {}),
    readJson(MANIFEST_FILE, []),
  ]);
  return <BoothClient initialPhysics={physics} initialMixer={mixer} records={records} physicsPath={PHYSICS_FILE} />;
}
