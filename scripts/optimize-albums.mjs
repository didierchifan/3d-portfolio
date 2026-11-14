/**
 * Turns the exported album PNGs into the AVIF pages the /architecture books load,
 * and writes app/architecture/albums.json with each page's number and placeholder color.
 *
 * The PNGs stay outside the repo. sharp is not a project dependency; install it without saving:
 *   npm i --no-save sharp && node scripts/optimize-albums.mjs ~/Desktop/albums-export
 *
 * Each album folder holds <album>_Page_NN.png. The first page is the front cover, the last the back
 * cover, and the pages between pair into spreads with even numbers on the left. Pages exported a little
 * wider than the rest carry bleed on their outer edge, so the crop keeps the spine edge.
 */
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const SOURCE = path.resolve((process.argv[2] ?? "~/Desktop/albums-export").replace(/^~/, os.homedir()));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PUBLIC = path.join(ROOT, "public/architecture");
const MANIFEST = path.join(ROOT, "app/architecture/albums.json");

const ALBUMS = ["beyond-drawing", "beyond-dwelling"];
/** Page size at 2x for a ~620px page; the small size serves phones and 1x screens. */
const SIZES = [
  { width: 1240, height: 1535 },
  { width: 620, height: 767 },
];
const AVIF = { quality: 55, effort: 6, chromaSubsampling: "4:4:4" };

const hex = ({ r, g, b }) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

async function pool(items, limit, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

const manifest = {};

for (const album of ALBUMS) {
  const dir = path.join(SOURCE, album);
  const files = (await fs.readdir(dir))
    .filter((f) => /_Page_\d+\.png$/i.test(f))
    .map((f) => ({ file: path.join(dir, f), n: Number(f.match(/_Page_(\d+)\.png$/i)[1]) }))
    .sort((a, b) => a.n - b.n);
  if (files.length % 2) throw new Error(`${album}: ${files.length} pages; a book of leaves needs an even count`);

  const out = path.join(PUBLIC, album);
  await fs.mkdir(out, { recursive: true });
  const pages = [];

  await pool(files.map((page, index) => ({ ...page, index })), 4, async ({ file, n, index }) => {
    // Faces alternate: the front cover and every front face sit on the right, every back face on the left.
    const right = index % 2 === 0;
    const position = right ? "left" : "right";
    const name = String(n).padStart(2, "0");
    for (const { width, height } of SIZES) {
      await sharp(file)
        .resize(width, height, { fit: "cover", position, kernel: "lanczos3" })
        .avif(AVIF)
        .toFile(path.join(out, `${name}-${width}.avif`));
    }
    const { dominant } = await sharp(file).resize(64, 80, { fit: "cover" }).stats();
    pages[index] = { n, color: hex(dominant) };
    console.log(`${album} p${name} ${right ? "right" : "left"}`);
  });

  // The board's color shows where it overhangs the paper: the cover's outer edge.
  const cover = files[0].file;
  const { width: cw, height: ch } = await sharp(cover).metadata();
  const edge = await sharp(cover).extract({ left: cw - Math.round(cw * 0.04), top: 0, width: Math.round(cw * 0.04), height: ch }).stats();
  const [r, g, b] = edge.channels.map((c) => c.mean);

  manifest[album] = { width: SIZES[0].width, height: SIZES[0].height, sizes: SIZES.map((s) => s.width), board: hex({ r, g, b }), pages };
}

await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
console.log(`wrote ${path.relative(ROOT, MANIFEST)}`);
