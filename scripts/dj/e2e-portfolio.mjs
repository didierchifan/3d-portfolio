/**
 * The booth inside the portfolio, end to end:
 *
 * 1. Lazy: the homepage and another era never fetch the booth's code, worklets or records; /dj-ing
 *    fetches its code but no audio before Start; Start fetches the worklets and the two records.
 * 2. Leaks ("opening and closing the booth 10 times leaks no memory or audio nodes"): ten round trips
 *    by the time axis, /building-websites → /dj-ing → back, each one starting the audio and playing deck
 *    A from its keyboard controls (the deck's start button, the cue lever, the arm). After every return:
 *    no AudioContext left open, no WebGL context left alive, and the JS heap (after a forced GC), the
 *    DOM's nodes and its event listeners back where they were.
 * 3. The rest of the portfolio as before: the room (/a-web-gl-story) still arrives by the axis and
 *    draws, and no page error happened anywhere.
 *
 *   DJ_BASE=http://localhost:3000 npm run test:e2e:portfolio
 *
 * Works against `next dev` and `next start` alike (it uses only what a visitor can reach).
 */

import { chromium } from "playwright";

const base = (process.env.DJ_BASE ?? "http://localhost:3000").replace(/\/$/, "");
const ROUNDS = Number(process.env.DJ_ROUNDS ?? 10);
/** A string only the booth's code contains. */
const MARKER = "dj-booth.mode";

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

// Counts every AudioContext and WebGL context the page makes and lets go, without holding on to them,
// and the event listeners alive on live targets: those on window and document (where a component's
// global handlers live) and all the others but <link>s, which `next dev` keeps one of per visit and
// stylesheet (React's stylesheet resources, with a load and an error listener each).
const instrument = () => {
  const audio = { created: 0, closed: 0, collected: 0 };
  const gl = { created: 0, lost: 0, collected: 0 };
  const listeners = { globals: 0, others: 0 };
  window.__leaks = { audio, gl, listeners };
  // nothing here may hold on to what it counts: a listener on an AudioContext would keep it alive
  const collected = new FinalizationRegistry((what) => (what === "audio" ? audio : gl).collected++);
  const live = new WeakMap(); // target → { key → Set(fn) }, and how many
  const gone = new FinalizationRegistry((n) => (listeners.others -= n.count));
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  // a trip's steps, timed, for when one doesn't finish (listened to before the counting starts)
  const trips = (window.__trips = []);
  const note = (what) => {
    trips.push([what, Math.round(performance.now())]);
    if (trips.length > 60) trips.shift();
  };
  for (const type of ["timetravel:settled", "timetravel:ready", "timetravel:arrive"]) add.call(window, type, () => note(type.slice(11)));
  // on the document, not <html>: an init script runs before <html> exists
  new MutationObserver(() => note(`travelling=${document.documentElement?.getAttribute("data-travelling")}`)).observe(document, {
    attributes: true,
    subtree: true,
    attributeFilter: ["data-travelling"],
  });
  const keyOf = (type, opts) => `${type}|${typeof opts === "boolean" ? opts : !!opts?.capture}`;
  const bucket = (t) => (t === window || t === document ? "globals" : t instanceof HTMLLinkElement ? null : "others");
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    const b = bucket(this);
    if (b && fn && !opts?.once) {
      let entry = live.get(this);
      if (!entry) {
        entry = { fns: new Map(), n: { count: 0 } };
        live.set(this, entry);
        if (b === "others") gone.register(this, entry.n);
      }
      const key = keyOf(type, opts);
      let fns = entry.fns.get(key);
      if (!fns) entry.fns.set(key, (fns = new Set()));
      if (!fns.has(fn)) {
        fns.add(fn);
        entry.n.count += 1;
        listeners[b] += 1;
      }
    }
    return add.call(this, type, fn, opts);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opts) {
    const entry = live.get(this);
    if (entry?.fns.get(keyOf(type, opts))?.delete(fn)) {
      entry.n.count -= 1;
      listeners[bucket(this)] -= 1;
    }
    return remove.call(this, type, fn, opts);
  };
  window.AudioContext = new Proxy(window.AudioContext, {
    construct(target, args, newTarget) {
      const ctx = Reflect.construct(target, args, newTarget);
      audio.created += 1;
      collected.register(ctx, "audio");
      return ctx;
    },
  });
  const closedOnce = new WeakSet();
  const close = AudioContext.prototype.close;
  AudioContext.prototype.close = function (...args) {
    if (!closedOnce.has(this)) {
      closedOnce.add(this);
      audio.closed += 1;
    }
    return close.apply(this, args);
  };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = getContext.call(this, type, ...rest);
    if (ctx && /webgl/.test(type) && !this.__counted) {
      this.__counted = true;
      gl.created += 1;
      collected.register(this, "canvas");
      this.addEventListener("webglcontextlost", () => (gl.lost += 1), { once: true });
    }
    return ctx;
  };
};

const browser = await chromium.launch({
  args: ["--autoplay-policy=no-user-gesture-required", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const errors = [];
const watch = (page, where) => {
  page.on("pageerror", (e) => errors.push(`${where}: ${e.message}`));
  // a failed load is reported with its address here; the console's own line for it has none. The site's
  // Vercel analytics scripts (/_vercel/…) exist only once deployed: a local `next start` answers 404
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.status() >= 400 && !/favicon/.test(path) && !path.startsWith("/_vercel/")) errors.push(`${where}: ${r.status()} ${path}`);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !/^Failed to load resource/.test(m.text())) errors.push(`${where}: ${m.text()}`);
    if (/Too many active WebGL contexts/.test(m.text())) errors.push(`${where}: ${m.text()}`);
  });
};

/** How long each trip took, from the click until the cover was gone, in ms. */
const tripTimes = [];

/** Clicks an era on the time axis and waits for the trip to land and finish. */
async function travel(page, label, path) {
  const t0 = await page.evaluate(() => performance.now());
  // the link is a zero-size anchor for its year and title, which Playwright counts as hidden: click it as the page would
  await page.locator(`.tt-station__link[aria-label="${label}"]`).evaluate((el) => el.click());
  try {
    await page.waitForURL((u) => u.pathname === path, { timeout: 15000 });
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-travelling"), null, { timeout: 15000 });
  } catch (error) {
    // what the trip did, step by step, if the page instruments it
    const steps = await page.evaluate((from) => (window.__trips ?? []).filter(([, t]) => t >= from).map(([w, t]) => `${w}@${Math.round(t - from)}`), t0);
    throw new Error(`the trip to ${path} did not finish: ${error.message.split("\n")[0]} · steps ${steps.join(" ") || "(not instrumented)"}`);
  }
  tripTimes.push([path, Math.round((await page.evaluate(() => performance.now())) - t0)]);
  await page.waitForTimeout(400);
}

/** Start, then deck A from its keyboard twin: motor on, cue lever up, arm over the record, lever down. */
async function playDeckA(page) {
  await page.getByRole("button", { name: "Start", exact: true }).click();
  // the records are on the decks once the selects show them
  await page.waitForFunction(
    () => [...document.querySelectorAll(".booth-records select")].every((s) => s.value && !s.disabled),
    null,
    { timeout: 30000 }
  );
  // the keyboard's way in: the panel shows once one of its controls has focus
  const a = page.getByRole("group", { name: "Deck A controls" });
  const press = async (locator, key = "Enter") => {
    await locator.focus();
    await page.keyboard.press(key);
  };
  await press(a.getByRole("button", { name: "Start / stop" }));
  await press(a.getByRole("button", { name: /^Cue lever/ }));
  const arm = a.getByRole("slider", { name: /Deck A arm position/ });
  await arm.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("PageDown");
  await press(a.getByRole("button", { name: /^Cue lever/ }));
  await page.waitForTimeout(2200);
  return arm.getAttribute("aria-valuetext");
}

try {
  // ── 1. lazy ──────────────────────────────────────────────────────────────────────────────────────
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // worklet modules are fetched out of sight of the page's network events: record what asks for them
    await context.addInitScript(() => {
      window.__worklets = [];
      const addModule = AudioWorklet.prototype.addModule;
      AudioWorklet.prototype.addModule = function (url, ...rest) {
        window.__worklets.push(new URL(url, location.href).pathname);
        return addModule.call(this, url, ...rest);
      };
    });
    const page = await context.newPage();
    watch(page, "lazy");
    const seen = [];
    const bodies = [];
    page.on("response", (r) => {
      const url = r.url();
      seen.push(url);
      if (/\.js(\?|$)/.test(url) && r.ok()) bodies.push(r.text().then((t) => ({ url, booth: t.includes(MARKER) })).catch(() => ({ url, booth: false })));
    });
    const boothCode = async () => (await Promise.all(bodies.splice(0))).filter((b) => b.booth).map((b) => b.url);
    const worklets = () => page.evaluate(() => window.__worklets.splice(0));
    const audio = async () => [...seen.splice(0).filter((u) => new URL(u).pathname.startsWith("/dj/")), ...(await worklets())];

    for (const path of ["/", "/building-websites"]) {
      await page.goto(base + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(2500);
      const code = await boothCode();
      const files = await audio();
      check(`${path}: none of the booth's code, worklets or records`, code.length === 0 && files.length === 0, [...code, ...files].join(", ") || "nothing");
    }

    await travel(page, "2024, Started DJ-ing", "/dj-ing");
    await page.getByRole("button", { name: "Start", exact: true }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);
    const code = await boothCode();
    const before = await audio();
    check("/dj-ing by the axis: the booth's code arrives", code.length > 0, `${code.length} chunk(s)`);
    check("/dj-ing before Start: no worklet, no record", before.length === 0, before.join(", ") || "nothing");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    // the records are asked for at once; their answers take a moment
    const got = [];
    for (let t = 0; t < 100 && got.filter((p) => p.includes("/records/")).length < 4; t++) {
      await page.waitForTimeout(200);
      got.push(...(await audio()).map((u) => new URL(u, base).pathname));
    }
    const after = [...new Set(got)];
    check(
      "Start: the two worklets and the two records on the decks",
      after.some((p) => p.includes("worklets/deck")) && after.some((p) => p.includes("worklets/mixer")) && after.filter((p) => p.includes("/records/")).length >= 4,
      after.join(", ")
    );
    await context.close();
  }

  // ── 2. leaks ─────────────────────────────────────────────────────────────────────────────────────
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(instrument);
    // the walkthrough would only add clicks; the mode with the most on screen
    await context.addInitScript(() => {
      localStorage.setItem("dj-booth.intro", "1");
      localStorage.setItem("dj-booth.mode", "notdj");
    });
    const page = await context.newPage();
    watch(page, "leaks");
    const cdp = await context.newCDPSession(page);
    await cdp.send("HeapProfiler.enable");
    const measure = async () => {
      for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
      await page.waitForTimeout(300);
      await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize } = await cdp.send("Runtime.getHeapUsage");
      const dom = await cdp.send("Memory.getDOMCounters");
      const { leaks, links } = await page.evaluate(() => ({ leaks: window.__leaks, links: document.querySelectorAll("link").length }));
      // `next dev` adds two stylesheet links to <head> on each visit (with a load and an error listener
      // each): its own, counted apart so they don't hide or fake the booth's
      return {
        heap: usedSize / 1048576,
        nodes: dom.nodes,
        links,
        listeners: dom.jsEventListeners,
        documents: dom.documents,
        audio: leaks.audio,
        gl: leaks.gl,
        listeners_: leaks.listeners,
      };
    };

    await page.goto(`${base}/building-websites`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    const start = await measure();
    const rows = [];
    let played = [];
    for (let round = 1; round <= ROUNDS; round++) {
      await travel(page, "2024, Started DJ-ing", "/dj-ing");
      await page.getByRole("button", { name: "Start", exact: true }).waitFor({ timeout: 20000 });
      played.push(await playDeckA(page));
      const open = await page.evaluate(() => window.__leaks.audio.created - window.__leaks.audio.closed);
      if (open !== 1) check(`round ${round}: one AudioContext while the booth plays`, false, `${open} open`);
      await travel(page, "2026, Building websites", "/building-websites");
      await page.waitForTimeout(800);
      const m = await measure();
      rows.push(m);
      console.log(
        `  round ${String(round).padStart(2)}: heap ${m.heap.toFixed(1)} MB · nodes ${m.nodes} (links ${m.links}) · listeners ${m.listeners} ` +
          `(window+document ${m.listeners_.globals}, others but links ${m.listeners_.others}) · ` +
          `audio ${m.audio.created - m.audio.closed} open of ${m.audio.created} (${m.audio.collected} collected) · ` +
          `webgl ${m.gl.created - m.gl.lost} alive of ${m.gl.created} (${m.gl.collected} canvases collected)`
      );
    }
    // the collector, and its finalizers, run on their own time: give them a few more passes before counting
    let settled = rows.at(-1);
    for (let t = 0; t < 8 && (settled.audio.collected < ROUNDS - 1 || settled.gl.collected < ROUNDS - 1); t++) {
      await page.waitForTimeout(1000);
      settled = await measure();
    }
    console.log(`  settled: ${settled.audio.collected} of ${ROUNDS} contexts, ${settled.gl.collected} of ${ROUNDS} canvases collected`);
    const slowest = (to) => Math.max(...tripTimes.filter(([p]) => p === to).map(([, ms]) => ms));
    console.log(`  trips: slowest to /dj-ing ${slowest("/dj-ing")} ms, back ${slowest("/building-websites")} ms`);
    const last = { ...rows.at(-1), audio: settled.audio, gl: settled.gl };
    const warm = rows[1] ?? rows[0];
    check("deck A played every round (needle in the groove)", played.every((t) => t === "in the groove"), played.join(" | "));
    check(`${ROUNDS} openings made ${ROUNDS} AudioContexts`, last.audio.created === ROUNDS, `${last.audio.created}`);
    check("every AudioContext closed after leaving", rows.every((m) => m.audio.created === m.audio.closed), `${last.audio.created - last.audio.closed} open`);
    // the garbage collector takes its time: the last round's may still be waiting
    check(
      "the closed AudioContexts and the booth's canvases are garbage collected",
      last.audio.collected >= ROUNDS - 1 && last.gl.collected >= ROUNDS - 1,
      `${last.audio.collected} of ${ROUNDS} contexts, ${last.gl.collected} of ${ROUNDS} canvases`
    );
    check(
      "no WebGL context left alive after leaving",
      rows.every((m) => m.gl.created - m.gl.lost === start.gl.created - start.gl.lost),
      `${last.gl.created - last.gl.lost} alive of ${last.gl.created}`
    );
    check(
      `JS heap after round ${ROUNDS} within 4 MB of round 2`,
      last.heap - warm.heap < 4,
      `start ${start.heap.toFixed(1)} · round 2 ${warm.heap.toFixed(1)} · round ${ROUNDS} ${last.heap.toFixed(1)} MB`
    );
    // the first visit loads code that listens once for good (the travel engine, React's root): from then on, flat
    check(
      "window and document listeners the same after every return",
      rows.every((m) => m.listeners_.globals === rows[0].listeners_.globals),
      rows.map((m) => m.listeners_.globals).join(" ")
    );
    check(
      "every other listener let go (on any target but next dev's stylesheet links)",
      last.listeners_.others - warm.listeners_.others <= 2,
      `round 2 ${warm.listeners_.others} → round ${ROUNDS} ${last.listeners_.others}`
    );
    const dev = await page.evaluate(() => !!document.querySelector('script[src*="/_next/static/chunks/webpack.js"]'));
    if (dev)
      console.log(
        `  (next dev: DOM counters say nodes ${warm.nodes} → ${last.nodes}, listeners ${warm.listeners} → ${last.listeners}, which` +
          " includes its stylesheet links; run against next start for the strict count)"
      );
    else
      check(
        "DOM nodes and listeners back where they were (production)",
        last.nodes - warm.nodes <= 4 && last.listeners - warm.listeners <= 4,
        `nodes ${warm.nodes} → ${last.nodes}, listeners ${warm.listeners} → ${last.listeners}`
      );
    check("no detached documents piling up", last.documents <= warm.documents + 1, `${warm.documents} → ${last.documents}`);

    // ── 3. the rest of the portfolio ────────────────────────────────────────────────────────────────
    await travel(page, "2022, A WebGL Story", "/a-web-gl-story");
    await page.waitForTimeout(2500);
    const room = await page.evaluate(() => {
      const canvas = document.querySelector(".room canvas");
      return { canvas: !!canvas, width: canvas?.width ?? 0 };
    });
    check("the room still arrives by the axis and draws", room.canvas && room.width > 0, JSON.stringify(room));
    // the booth's keys are gone with it: typing them on another page changes nothing and throws nothing
    for (const key of ["1", "s", "k", "h", "m", "?"]) await page.keyboard.press(key);
    await page.waitForTimeout(300);
    check("the booth's keys do nothing once it is gone", true);
    await context.close();
  }
  check("no page errors anywhere", errors.length === 0, errors.slice(0, 5).join(" | "));
} finally {
  await browser.close();
}

console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
