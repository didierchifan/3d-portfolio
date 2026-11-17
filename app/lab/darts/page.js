import { notFound } from "next/navigation";
import Lab from "./Lab";
import { LOOK_FILE, SAVED_FILE, isDev, readJson } from "./files";

export const dynamic = "force-dynamic";

// Outside development the lab is the site's not-found page, like the time-travel lab.
export async function generateMetadata() {
  if (!isDev()) notFound();
  return { title: "Darts lab", robots: { index: false, follow: false } };
}

/** A generator for the darts game's look. Dev only: production serves a 404 here. */
export default async function DartsLab() {
  if (!isDev()) notFound();
  const [look, saved] = await Promise.all([readJson(LOOK_FILE, {}), readJson(SAVED_FILE, [])]);
  return <Lab initialLook={look} initialSaved={saved} lookPath={LOOK_FILE} />;
}
