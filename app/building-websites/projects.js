import catan from "./shots/catan.jpg";
import scandalos from "./shots/scandalos.jpg";
import puya from "./shots/puya.jpg";
import golf from "./shots/golf.jpg";
import sunday from "./shots/sunday.jpg";

/**
 * The websites on /building-websites, in the order they are listed. `shot` is a 2400×1500 capture of the live
 * site's first screen. `swatch` is that site's dominant color, painted under the picture so nothing
 * flashes while it loads.
 */
export const PROJECTS = [
  {
    id: "catan",
    name: "Settlers of Catan 3D",
    domain: "didierchifan.xyz",
    url: "https://www.didierchifan.xyz",
    year: 2025,
    kind: "WebGL experiment",
    line: "A 3D island builder. Click any hex to change its terrain, or shuffle the whole board.",
    shot: catan,
    swatch: "#3f86c0",
  },
  {
    id: "scandalos",
    name: "Scandalos Music",
    domain: "scandalosmusic.com",
    url: "https://www.scandalosmusic.com",
    year: 2025,
    kind: "Record label",
    line: "Videos, music and demos from the label, playing on a vintage TV.",
    shot: scandalos,
    swatch: "#6c8db0",
  },
  {
    id: "puya",
    name: "Puya",
    domain: "puya.ro",
    url: "https://www.puya.ro",
    year: 2026,
    kind: "Artist site",
    line: "The official site of the Bucharest rapper: twelve albums as cassettes in a 3D boombox.",
    shot: puya,
    swatch: "#685884",
  },
  {
    id: "golf",
    name: "Elite Golf Construction",
    domain: "elitegolfconstruction.com",
    url: "https://elitegolfconstruction.com",
    year: 2026,
    kind: "Construction company",
    line: "Turnkey golf course construction, from the first earthworks to the final grow-in.",
    shot: golf,
    swatch: "#39432c",
  },
  {
    id: "sunday",
    name: "SUNDAYarchive",
    domain: "sundayarchive.xyz",
    url: "https://www.sundayarchive.xyz",
    year: 2026,
    kind: "Photo archive",
    line: "Film photographs by Delia and friends, on a wall you can drag in every direction.",
    shot: sunday,
    swatch: "#dfe9f0",
  },
];
