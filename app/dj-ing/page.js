import BoothLoader from "./BoothLoader";
import "./page.css";

export const metadata = {
  title: "DJ-ing | Didier Chifan",
  description:
    "A DJ booth in the browser: two Technics SL-1200MK7s and an Ecler WARM4. Nothing is synced: match the records by ear, with the pitch faders and your hands on the platters.",
};

/** 2024 on the time axis: the year I started DJ-ing, as a booth to play. */
export default function DjPage() {
  return <BoothLoader />;
}
