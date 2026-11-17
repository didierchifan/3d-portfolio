import { notFound } from "next/navigation";
import Homepage from "../page";

export const metadata = { title: "Time travel controls", robots: { index: false, follow: false } };

/**
 * The room, with the time travel's leva panel on top: the only address that shows the panel.
 * TimeTravel.jsx treats this path as the room's era and draws the panel here. Dev only: production
 * serves a 404 and never ships leva.
 */
export default function Controls() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <Homepage />;
}
