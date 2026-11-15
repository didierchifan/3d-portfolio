/**
 * Turns @a18.uauim's posts (a18-posts.json, saved by scripts/collect-a18.mjs) into the /teaching
 * wall: downloads each post's picture into app/teaching/shots/ as a 640px WebP and rewrites
 * app/teaching/projects.js, oldest post first.
 *
 * sharp is not a project dependency; install it without saving:
 *   npm i --no-save sharp && node scripts/import-a18.mjs ~/Downloads/a18-posts.json
 *
 * Options: --from 2019 --to 2022 keeps the posts made in those years (the default).
 *          --out <dir> writes somewhere other than app/teaching (for a dry run).
 *
 * Captions come in a few shapes:
 *   "E4 / 2022-2023 / Emerging space. A house for one person / House with inner courtyard"
 *     then "project and drawings by Ana-Maria Pință @handle"   (exercise / year / theme / title)
 *   "Gatti Wool Factory, Roma, Italy, 1951, Pier Luigi Nervi | positive-negative"
 *     then "student: Maria Ioana Raluca"                          (a reference building, studied)
 *   "Tash Rabat Caravanserai, Naryn, Kyrgystan" then "Daria Zamfira | @zamfira.daria" per student.
 * Most name no academic year: a post then gets the one its posting date falls in (a year starts in
 * September), except that an E3–E5 posted in the autumn is a late post of the year before. Re-running is
 * safe: pictures already downloaded are kept, and pictures of posts no longer on the wall are removed.
 */
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require("sharp");
} catch {
  console.error("sharp is missing. Run: npm i --no-save sharp");
  process.exit(1);
}

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const source = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!source) {
  console.error("Usage: node scripts/import-a18.mjs <a18-posts.json> [--from 2019] [--to 2022] [--out app/teaching]");
  process.exit(1);
}
const FROM = Number(flag("from", 2019));
const TO = Number(flag("to", 2022));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.resolve(ROOT, flag("out", "app/teaching"));
const SHOTS = path.join(OUT, "shots");
/** The title block shows a picture at most 340px wide: 640px covers it on a 2x screen. */
const SIZE = 640;
const WEBP = { quality: 78, effort: 5 };

const hex = ({ r, g, b }) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const pad = (n) => String(n).padStart(2, "0");

/* ---------- Captions ---------- */

const HANDLE = /@[\w.]+/g;
const HASHTAG = /#[\p{L}\p{N}_]+/gu;
const clean = (s) => s.replace(HANDLE, "").replace(HASHTAG, "").replace(/\s+/g, " ").replace(/[\s|,;:.]+$/, "").trim();
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Words that follow a name in a byline but are not one: the school, the studio, the year. */
const NOT_A_NAME = /students?|studen[tț]i|umfst|uauim|studio|universit|\byear\b|\d/i;
const splitNames = (s) =>
  s
    .split(/\s*(?:,|&|\band\b|\bși\b|\bsi\b)\s*/i)
    .map(clean)
    .filter((name) => name && !NOT_A_NAME.test(name));

function parseCaption(caption) {
  const lines = caption
    .split("\n")
    .map((line) => line.replace(HASHTAG, "").trim())
    .filter((line) => line && !/^[.\-–—·•_]+$/.test(line) && !/^@?a18\.uauim$/i.test(line));
  const head = lines[0] ?? "";
  let exercise = null;
  let year = null;
  let title;
  let theme = null;
  if (/^E\s?\d{1,2}\s*\//i.test(head)) {
    // Exercise / [year /] [theme /] title
    const rest = [];
    for (const part of head.split(/\s*\/\s*/).map((p) => p.trim()).filter(Boolean)) {
      const ex = part.match(/^E\s?(\d{1,2})$/i);
      const yr = part.match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
      if (ex && !exercise) exercise = `E${ex[1]}`;
      else if (yr && !year) year = `${yr[1]}–${yr[2]}`;
      else rest.push(part);
    }
    title = rest.length ? rest[rest.length - 1] : "";
    theme = rest.length > 1 ? rest.slice(0, -1).join(" / ") : null;
  } else {
    // A name, then (after " / " or " | ") the architects, the material or the kind of drawing.
    const [name, ...more] = head.split(/\s*[/|]\s+/);
    title = name;
    theme = more.length ? more.join(" / ") : null;
    // A long first line is a statement ("The hypostyle space - ordered, geometric, …"): its subject names it.
    if (title.length > 60 && / [-–] /.test(title)) title = title.split(/ [-–] /)[0];
  }
  title = capital(clean(title)) || "Untitled";
  if (!year) {
    const m = caption.match(/\b(20\d{2})\s*[-–]\s*(20\d{2})\b/);
    if (m && Number(m[2]) === Number(m[1]) + 1) year = `${m[1]}–${m[2]}`;
  }
  if (!exercise && /model study|machet/i.test(caption)) exercise = "Model study";

  // "student: A", "project and drawings by: A, B" on one line, or one "Name | @handle" line per student.
  let students = [];
  const named = caption.match(/\bstudents?\s*:\s*([^\n]+)/i);
  const by = caption.match(/\b(?:project|projects|drawings?|proiect|desene)\b[^\n]*?\bby\s*:?\s+([^\n]+)/i);
  if (named) students = splitNames(named[1]);
  else if (by && !/students?\b/i.test(by[1])) students = splitNames(by[1]);
  if (!students.length) {
    students = lines
      .filter((line) => /\|\s*@/.test(line) && !/universit|uauim/i.test(line))
      .map((line) => clean(line.split("|")[0]))
      .filter(Boolean);
  }
  // "Hypostyle space study, Ramona Vizireanu": the student is named in the title.
  const study = !students.length && title.match(/^(.*?\bstudy),\s+(.+)$/i);
  if (study) {
    title = study[1];
    students = splitNames(study[2]);
  }
  return { title, theme, exercise, year, students };
}

/**
 * The academic year a post belongs to when its caption doesn't say: the one its posting date falls in
 * (September starts a new one). E3–E5 are spring exercises, so one posted in the autumn is a late post
 * of the year before.
 */
function academicYear(date, exercise) {
  const y = date.getUTCFullYear();
  let start = date.getUTCMonth() >= 8 ? y : y - 1;
  const n = Number(exercise?.match(/^E(\d+)$/)?.[1]);
  if (n >= 3 && date.getUTCMonth() >= 8) start -= 1;
  return `${start}–${start + 1}`;
}

/* ---------- Import ---------- */

async function pool(items, limit, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

const raw = JSON.parse(await fs.readFile(path.resolve(source.replace(/^~/, os.homedir())), "utf8"));
const posts = raw
  .filter((p) => p.code && p.taken_at && p.images?.length)
  .map((p) => {
    const date = new Date(p.taken_at * 1000);
    const parsed = parseCaption(p.caption ?? "");
    return { ...p, ...parsed, date, year: parsed.year ?? academicYear(date, parsed.exercise), dated: !parsed.year };
  })
  .sort((a, b) => a.taken_at - b.taken_at);

const keep = posts.filter((p) => {
  const y = p.date.getUTCFullYear();
  return y >= FROM && y <= TO;
});
console.log(`${raw.length} posts read, ${keep.length} posted ${FROM}–${TO}.`);

await fs.mkdir(SHOTS, { recursive: true });
const swatches = {};
await pool(keep, 4, async (p) => {
  const file = path.join(SHOTS, `${p.code}.webp`);
  const exists = await fs.stat(file).then(() => true, () => false);
  if (!exists) {
    const res = await fetch(p.images[0].url);
    if (!res.ok) throw new Error(`${p.code}: picture download failed (${res.status}). The links expire; save the posts again.`);
    const input = Buffer.from(await res.arrayBuffer());
    await sharp(input).rotate().resize(SIZE, SIZE, { fit: "inside", withoutEnlargement: true }).webp(WEBP).toFile(file);
  }
  const { dominant } = await sharp(file).resize(32, 32, { fit: "cover" }).stats();
  swatches[p.code] = hex(dominant);
  process.stdout.write(".");
});
process.stdout.write("\n");

// Pictures of posts no longer on the wall go.
const wanted = new Set(keep.map((p) => `${p.code}.webp`));
for (const name of await fs.readdir(SHOTS)) {
  if (/\.(webp|jpe?g)$/i.test(name) && !wanted.has(name)) {
    await fs.unlink(path.join(SHOTS, name));
    console.log(`removed shots/${name}`);
  }
}

const ident = (code) => "s_" + code.replace(/[^A-Za-z0-9]/g, "_");
const str = (s) => JSON.stringify(s);
const day = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const body = `${keep.map((p) => `import ${ident(p.code)} from "./shots/${p.code}.webp";`).join("\n")}

/**
 * The student projects on /teaching, oldest post first: the wall reads in this order. Each is one post
 * on @a18.uauim. \`code\` is the post's Instagram shortcode, \`year\` the academic year it belongs to,
 * \`exercise\` the studio exercise (E1–E5), \`date\` the day it was posted, \`swatch\` the picture's
 * dominant color (painted under it while it loads). \`shot\` is the post's picture, self-hosted
 * (Instagram's image links expire).
 *
 * Generated by scripts/import-a18.mjs from the captions of the posts made in ${FROM}–${TO}.
 * Fix a caption here if it reads wrong; re-running the import rewrites this file.
 */
export const PROJECTS = [
${keep
  .map(
    (p) => `  {
    code: ${str(p.code)},
    title: ${str(p.title)},
    students: ${str(p.students)},
    exercise: ${str(p.exercise)},
    year: ${str(p.year)},
    date: ${str(day(p.date))},
    swatch: ${str(swatches[p.code])},
    shot: ${ident(p.code)},
  },`,
  )
  .join("\n")}
];
`;
await fs.writeFile(path.join(OUT, "projects.js"), body);

const noStudents = keep.filter((p) => !p.students.length);
const dated = keep.filter((p) => p.dated);
console.log(`wrote ${path.relative(ROOT, path.join(OUT, "projects.js"))} with ${keep.length} projects.`);
if (dated.length) console.log(`${dated.length} captions name no academic year; dated by posting day: ${dated.map((p) => p.code).join(", ")}`);
if (noStudents.length) console.log(`${noStudents.length} captions name no students: ${noStudents.map((p) => p.code).join(", ")}`);
