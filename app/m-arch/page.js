import Shelf from "./Shelf";
import { albums } from "./albums";
import "./book.css";

export const metadata = {
  title: "Architecture | Didier Chifan",
  description: "Beyond Dwelling and Beyond Drawing: two albums of drawings from Didier Chifan's architectural background.",
};

export default function ArchitecturePage() {
  return <Shelf albums={albums} />;
}
