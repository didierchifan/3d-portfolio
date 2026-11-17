import Punctoranj from "./Punctoranj";
import "./punctoranj.css";

export const metadata = {
  title: "PUNCTORANJ | Didier Chifan",
  description: "PUNCTORANJ, Didier Chifan's architecture studio, 2021: its website, live.",
};

export default function PunctoranjPage() {
  return <Punctoranj year={new Date().getFullYear()} />;
}
