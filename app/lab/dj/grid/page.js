import { notFound } from "next/navigation";
import { MANIFEST_FILE, isDev, readJson } from "../files";
import GridClient from "./GridClient";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  if (!isDev()) notFound();
  return { title: "Beatgrid check", robots: { index: false, follow: false } };
}

/**
 * Checks and corrects each record's bpm and firstDownbeatSec by ear and by eye: a click on the grid over
 * the music, and every beat stacked on top of the others. Saving rewrites the manifest. Dev only.
 */
export default async function GridLab() {
  if (!isDev()) notFound();
  const records = await readJson(MANIFEST_FILE, []);
  return <GridClient records={records} manifestPath={MANIFEST_FILE} />;
}
