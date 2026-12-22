import { notFound } from "next/navigation";
import LabClient from "./LabClient";
import { LOOK_FILE, SAVED_FILE, isDev, readJson } from "./files";

export const dynamic = "force-dynamic";

// Outside development the lab is the site's not-found page, like the other labs.
export async function generateMetadata() {
  if (!isDev()) notFound();
  return { title: "Macintosh lab", robots: { index: false, follow: false } };
}

/** The Macintosh on the homepage's axis, and the dive into its screen. Dev only: production serves a 404. */
export default async function MacLab() {
  if (!isDev()) notFound();
  const [look, saved] = await Promise.all([readJson(LOOK_FILE, {}), readJson(SAVED_FILE, [])]);
  return <LabClient initialLook={look} initialSaved={saved} lookPath={LOOK_FILE} />;
}
