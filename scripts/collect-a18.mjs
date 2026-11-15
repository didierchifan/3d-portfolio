/**
 * Saves every post of @a18.uauim as a18-posts.json, for scripts/import-a18.mjs.
 *
 * Instagram only lists a profile's older posts to someone logged in, so this opens Chrome with a fresh,
 * temporary profile and waits for you to log in there (any account; the profile is public). Then it
 * scrolls the profile to the end and keeps every post the page loads: the first ones arrive inside the
 * page, the rest in the page's own requests as it scrolls. Nothing else is requested. The temporary
 * profile, with the login in it, is deleted when it is done.
 *
 * playwright-core drives the Chrome you have installed; neither it nor sharp is a project dependency:
 *   npm i --no-save playwright-core sharp
 *   node scripts/collect-a18.mjs                         (writes ~/Downloads/a18-posts.json)
 *   node scripts/import-a18.mjs ~/Downloads/a18-posts.json
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  console.error("playwright-core is missing. Run: npm i --no-save playwright-core sharp");
  process.exit(1);
}

const USERNAME = "a18.uauim";
const OUT = path.resolve((process.argv[2] ?? "~/Downloads/a18-posts.json").replace(/^~/, os.homedir()));
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), "a18-chrome-"));
const LOGIN_WAIT = 15 * 60 * 1000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const posts = new Map();

/** Any object that looks like one of the profile's posts: a shortcode, a timestamp and pictures. */
function harvest(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 40) return;
  if (Array.isArray(node)) {
    for (const n of node) harvest(n, depth + 1);
    return;
  }
  if (typeof node.code === "string" && typeof node.taken_at === "number" && (node.image_versions2 || node.carousel_media)) {
    // Sponsored posts from other accounts show up in the same responses.
    const owner = node.user?.username ?? node.owner?.username;
    if (!posts.has(node.code) && (!owner || owner === USERNAME)) {
      const media = node.carousel_media?.length ? node.carousel_media : [node];
      const images = media
        .map((m) => m.image_versions2?.candidates?.[0])
        .filter(Boolean)
        .map(({ url, width, height }) => ({ url, width, height }));
      if (images.length) posts.set(node.code, { code: node.code, taken_at: node.taken_at, caption: node.caption?.text ?? "", type: node.media_type, images });
    }
  }
  for (const key in node) if (node[key] && typeof node[key] === "object") harvest(node[key], depth + 1);
}

const ctx = await chromium.launchPersistentContext(PROFILE, { channel: "chrome", headless: false, viewport: null, args: ["--window-size=1100,950"] });
try {
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on("response", async (res) => {
    if (!/\/graphql\/query|\/api\/graphql|\/api\/v1\/feed\//.test(res.url())) return;
    try {
      for (const chunk of (await res.text()).split("\n")) {
        if (chunk.trim().startsWith("{")) {
          try {
            harvest(JSON.parse(chunk));
          } catch {}
        }
      }
    } catch {}
  });

  await page.goto(`https://www.instagram.com/accounts/login/?next=%2F${USERNAME}%2F`, { waitUntil: "domcontentloaded" });
  console.log("Log in to Instagram in the Chrome window that just opened.");
  const deadline = Date.now() + LOGIN_WAIT;
  while (!(await ctx.cookies("https://www.instagram.com")).some((c) => c.name === "sessionid" && c.value)) {
    if (Date.now() > deadline) throw new Error("No login within 15 minutes.");
    await pause(2000);
  }

  await pause(3000);
  await page.goto(`https://www.instagram.com/${USERNAME}/`, { waitUntil: "domcontentloaded" });
  await pause(5000);
  for (const json of await page.$$eval('script[type="application/json"]', (els) => els.map((e) => e.textContent))) {
    try {
      harvest(JSON.parse(json));
    } catch {}
  }

  // Scroll until eight scrolls in a row bring nothing new.
  let still = 0;
  let last = posts.size;
  for (let i = 0; i < 300 && still < 8; i++) {
    await page.mouse.wheel(0, 2400);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await pause(1800 + Math.random() * 800);
    if (posts.size === last) still++;
    else {
      still = 0;
      last = posts.size;
      console.log(`${posts.size} posts…`);
    }
  }

  const list = [...posts.values()].sort((a, b) => b.taken_at - a.taken_at);
  fs.writeFileSync(OUT, JSON.stringify(list, null, 1));
  const oldest = list.length ? new Date(list[list.length - 1].taken_at * 1000).toISOString().slice(0, 10) : "none";
  console.log(`Saved ${list.length} posts to ${OUT} (oldest ${oldest}).`);
} finally {
  await ctx.close();
  fs.rmSync(PROFILE, { recursive: true, force: true });
}
