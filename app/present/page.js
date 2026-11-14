import Present from "./Present";
import { PROJECTS } from "./projects";
import "./present.css";

export const metadata = {
  title: "Present | Didier Chifan",
  description: `Websites Didier Chifan built recently: ${PROJECTS.map((p) => p.name).join(", ")}.`,
};

export default function PresentPage() {
  return <Present projects={PROJECTS} />;
}
