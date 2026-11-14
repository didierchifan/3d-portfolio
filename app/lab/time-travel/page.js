import { notFound } from "next/navigation";
import Lab from "./Lab";
import { CONFIG_FILE, SAVED_FILE, isDev, readJson } from "./files";

export const dynamic = "force-dynamic";

// Outside development the lab is the site's not-found page, with the site's own title. (The status is
// still 200: the root loading.js has started streaming before either guard runs.)
export async function generateMetadata() {
  if (!isDev()) notFound();
  return { title: "Time travel lab", robots: { index: false, follow: false } };
}

/** A generator for the time-travel transition. Dev only: production serves a 404 here. */
export default async function TimeTravelLab() {
  if (!isDev()) notFound();
  const [config, saved] = await Promise.all([readJson(CONFIG_FILE, {}), readJson(SAVED_FILE, [])]);
  return <Lab initialConfig={config} initialSaved={saved} configPath={CONFIG_FILE} />;
}
