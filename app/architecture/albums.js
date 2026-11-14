import manifest from "./albums.json";

/**
 * The two albums, in page order. albums.json comes from scripts/optimize-albums.mjs: each album's pages,
 * their placeholder colors, and the board color sampled from the cover's edge.
 *
 * Pages pair into leaves: the first page is the front cover (the first leaf's front), the second the
 * inside of the front cover (its back), and so on, until the back cover is the last leaf's back. Every
 * spread in between then pairs an even page on the left with the next odd page on the right.
 */
/** The first album opens with the page. */
const ALBUMS = [
  { id: "beyond-dwelling", title: "Beyond Dwelling" },
  { id: "beyond-drawing", title: "Beyond Drawing" },
];

const two = (n) => String(n).padStart(2, "0");

export const albums = ALBUMS.map(({ id, title }) => {
  const { pages, sizes, width, height, board } = manifest[id];
  const last = pages.length - 1;
  const describe = (k) => {
    if (k === 0) return `${title}, front cover`;
    if (k === 1) return `${title}, inside front cover`;
    if (k === last - 1) return `${title}, inside back cover`;
    if (k === last) return `${title}, back cover`;
    return `${title}, page ${pages[k].n}`;
  };
  const faces = pages.map((page, k) => ({
    n: page.n,
    color: page.color,
    alt: describe(k),
    src: `/architecture/${id}/${two(page.n)}-${sizes[0]}.avif`,
    srcSet: sizes.map((w) => `/architecture/${id}/${two(page.n)}-${w}.avif ${w}w`).join(", "),
  }));
  const leaves = [];
  for (let k = 0; k < faces.length; k += 2) leaves.push({ front: faces[k], back: faces[k + 1] });
  const cover = `/architecture/${id}/${two(pages[0].n)}-${sizes[sizes.length - 1]}.avif`;
  return { id, title, board, width, height, pageCount: pages.length, cover, leaves };
});
