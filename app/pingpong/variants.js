/**
 * The two tables, colored as built. Picked from the projects' own drawings and photos
 * (punctoranj.ro/project/ping-pong-6 and /pingpong-6-asap).
 *
 * `faces` runs clockwise from the top seat, as in game.js. `netSides` is how a net is painted on the side
 * facing a triangle: "net" in one color all over, or "face" in that triangle's own color (the ASAP table's
 * triangles are trays whose walls are the nets).
 */
export const VARIANTS = {
  original: {
    id: "original",
    name: "PP+6",
    caption: "Romanian Design Week",
    href: "https://punctoranj.ro/project/ping-pong-6",
    // Opposite triangles share one of three turquoises.
    faces: ["#7bb7b9", "#61a0af", "#9bcbcf", "#7bb7b9", "#61a0af", "#9bcbcf"],
    netSides: "net",
    net: "#f5862e",
    netTop: "#f5862e",
    post: "#f5862e",
    frame: "#1f1f1e",
    blade: "#1aabd1",
    bladeBack: "#1590b3",
    bladeEdge: "#f4f1ea",
    handle: "#f4f1ea",
    ball: "#e45223",
    // The ball's path, dashed as in the diagrams.
    trail: "#e45223",
  },
  asap: {
    id: "asap",
    name: "× ASAP",
    caption: "ASAP Recycling Park",
    href: "https://punctoranj.ro/project/pingpong-6-asap",
    // Yellow and black, alternating.
    faces: ["#f9eb32", "#161614", "#f9eb32", "#161614", "#f9eb32", "#161614"],
    netSides: "face",
    net: "#312e27",
    netTop: "#2a2824",
    post: "#3d3a35",
    frame: "#1a1a19",
    blade: "#1c1c1b",
    bladeBack: "#2b2a28",
    bladeEdge: "#f9eb32",
    handle: "#f9eb32",
    ball: "#e45223",
    // The ball's path, dashed in white.
    trail: "#ffffff",
  },
};

export const VARIANT_IDS = Object.keys(VARIANTS);
