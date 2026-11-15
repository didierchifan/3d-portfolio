import { PROJECTS } from "./projects";
import Teaching from "./Teaching";
import "./teaching.css";

export const metadata = {
  title: "Teaching | Didier Chifan",
  description: "Student projects from Atelier 18, the first-year studio at UAUIM Bucharest that Didier Chifan taught from 2019 to 2022.",
};

export default function TeachingPage() {
  return <Teaching projects={PROJECTS} />;
}
