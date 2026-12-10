import { notFound } from "next/navigation";
import Controls from "./Controls";

export const metadata = { title: "Homepage controls", robots: { index: false, follow: false } };

/**
 * The homepage with its leva panel on top: the only address that shows the panel. "save" writes
 * app/components/home/config.json, which "/" ships. A trip from here lands on the real era page, and
 * that page's Home link comes back here (TimeTravel.jsx). Dev only: production serves a 404.
 */
export default function ControlsPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <Controls />;
}
