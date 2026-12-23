import LabClient from "./LabClient";
import LOOK from "@/app/components/mac/look.json";
import { LOOK_FILE, SAVED_FILE, isDev, readJson } from "./files";

export const metadata = { title: "Macintosh lab", robots: { index: false, follow: false } };

/**
 * The homepage with its knobs: the Macintosh on the axis, its disks and the dive into its screen. In
 * development it reads look.json fresh and Save rewrites it; the live site serves the shipped look and
 * keeps saves in the browser.
 */
export default async function MacLab() {
  const dev = isDev();
  const [look, saved] = dev ? await Promise.all([readJson(LOOK_FILE, LOOK), readJson(SAVED_FILE, [])]) : [LOOK, []];
  return <LabClient initialLook={look} initialSaved={saved} canSave={dev} />;
}
