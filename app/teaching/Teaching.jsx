"use client";

import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { markYear, whenArrived } from "../components/time-travel/ready";

gsap.registerPlugin(CustomEase);
// The site's entrance curve (the time travel registers the same one): fast, overshoots, settles.
CustomEase.create("signature", "M0,0 C0.2,1.5 0.35,1 1,1");

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The joint between two tiles, px; the line between two years runs inside it. However many projects
 * there are, they all fit on one screen: below SMALL px a tile's joints close to 1px, so the pictures
 * keep the space.
 */
const GAP = 3;
const GAP_TIGHT = 1;
const SMALL = 18;
/** The title block: its picture is as wide as it is, its fields this tall under it. */
const CARD_MIN = 260;
const CARD_MAX = 340;
const FIELDS_H = 196;
/** Unveil (Museum of Motion): a wipe opens each frame while its picture settles from a slight zoom. */
const UNVEIL = { open: 1, settle: 1.2, from: 1.15, spread: 0.9, decodeWait: 1500 };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad3 = (n) => String(n).padStart(3, "0");
/** A caption that names nobody, or no exercise, reads as a dash. */
const byline = (p) => (p.students.length ? p.students.join(", ") : "—");
const tileLabel = (p) =>
  [p.title, p.students.length && `by ${p.students.join(", ")}`, [p.exercise, p.year].filter(Boolean).join(", ")].filter(Boolean).join(". ") +
  ". Opens the post on Instagram";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function posted(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return { label: `${d} ${MONTHS[m - 1]} ${y}`, t: y + (m - 1) / 12 + (d - 1) / 365 };
}

/** The largest square that fits `n` of them, `gap` apart, in a w × h box, and how many go in a row. */
function fit(w, h, n, gap) {
  let best = { s: 0, cols: 1 };
  if (w <= 0 || h <= 0 || !n) return best;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const s = Math.min((w - (cols - 1) * gap) / cols, (h - (rows - 1) * gap) / rows);
    if (s > best.s) best = { s, cols };
  }
  return { s: Math.floor(best.s), cols: best.cols };
}

/** The wall's layout for n projects in a stage: tile size, columns and joint width. */
function layout(w, h, n) {
  let gap = GAP;
  let { s, cols } = fit(w, h, n, gap);
  if (s < SMALL) {
    gap = GAP_TIGHT;
    ({ s, cols } = fit(w, h, n, gap));
  }
  return { s: Math.max(s, 4), cols, gap };
}

function useSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((s) => (s.w === width && s.h === height ? s : { w: width, h: height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/**
 * Which project is up (the same contract as /building-websites): a mouse hover or a keyboard focus brings one
 * up, a click opens its post. Touch has no hover, so the first tap brings a project up, the second opens it.
 */
function useActive() {
  const [active, setActiveState] = useState(null);
  const activeRef = useRef(null);
  const press = useRef({ type: "mouse", wasActive: true });

  const setActive = useCallback((i) => {
    activeRef.current = i;
    setActiveState(i);
  }, []);

  const bind = useCallback(
    (i) => ({
      onPointerDown: (e) => {
        press.current = { type: e.pointerType, wasActive: activeRef.current === i };
      },
      onPointerEnter: (e) => {
        if (e.pointerType === "mouse") setActive(i);
      },
      onFocus: (e) => {
        if (e.currentTarget.matches(":focus-visible")) setActive(i);
      },
      onClick: (e) => {
        const { type, wasActive } = press.current;
        press.current = { type: "mouse", wasActive: true };
        if (type !== "mouse" && !wasActive) {
          e.preventDefault();
          setActive(i);
        }
      },
    }),
    [setActive],
  );

  return { active, setActive, bind };
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * /teaching: the crit wall. Every project pinned at one size in one field, oldest first, sized so the
 * whole body of work fills the screen. The academic years are runs, not boxes: a stepped line in the
 * joints marks where one ends. The project under the pointer comes up as a drawing's title block, and
 * the time axis marks the day it was posted.
 */
export default function Teaching({ projects }) {
  const items = useMemo(() => projects.map((p, i) => ({ ...p, n: i + 1, url: `https://www.instagram.com/p/${p.code}/`, ...posted(p.date) })), [projects]);
  const { active, setActive, bind } = useActive();
  const stage = useRef(null);
  const wall = useRef(null);
  const unveil = useRef(null);
  const size = useSize(stage);
  const n = items.length;

  const { s, cols, gap } = layout(size.w, size.h, n);
  const u = s + gap;
  const rows = Math.ceil(n / cols);
  const wallW = cols * u - gap;
  const wallH = rows * u - gap;
  // Centered in the stage, both ways.
  const left = Math.max(0, (size.w - wallW) / 2);
  const top = Math.max(0, (size.h - wallH) / 2);

  // Where each academic year's run begins; the stepped line goes in front of every run but the first.
  const runs = useMemo(() => items.flatMap((p, i) => (i === 0 || items[i - 1].year !== p.year ? [{ year: p.year, first: i }] : [])), [items]);

  // The joint between two years: along the top of the row it starts in, down one step, back along the bottom.
  const jx = (c) => c * u - gap / 2;
  const jy = (r) => r * u - gap / 2;
  const joints = runs.slice(1).map(({ first }) => {
    const r = Math.floor(first / cols);
    const c = first % cols;
    return c === 0 ? `M ${wallW} ${jy(r)} H 0` : `M ${wallW} ${jy(r)} H ${jx(c)} V ${jy(r + 1)} H 0`;
  });

  const up = active == null ? null : items[active];

  // The axis marks the day the project that is up was posted.
  useEffect(() => markYear(up ? up.t : null), [up]);
  useEffect(() => () => markYear(null), []);

  // Unveil, once the wall first has a size: the frames open in reading order, oldest first, as the page
  // arrives (after a trip's intro starts, never under its cover). The lines between the years draw in last.
  const measured = size.w > 0 && size.h > 0;
  useIsomorphicLayoutEffect(() => {
    if (!measured || reducedMotion()) return;
    const root = stage.current;
    const frames = [...root.querySelectorAll("[data-frame]")];
    const pictures = frames.map((f) => f.querySelector("img")).filter(Boolean);
    const lines = [...root.querySelectorAll("[data-joint]")];
    const stagger = { grid: [rows, cols], from: "start", amount: Math.min(UNVEIL.spread, n * 0.05) };
    let alive = true;
    const ctx = gsap.context(() => {
      gsap.set(frames, { clipPath: "inset(100% 0% 0% 0%)" });
      gsap.set(pictures, { scale: UNVEIL.from });
      gsap.set(lines, { strokeDashoffset: 1 });
    });
    // `seen`: the visitor has just seen the wall whole (the homepage's Mac dived into it): it's at rest
    const cancel = whenArrived(async ({ seen }) => {
      await Promise.race([Promise.all(pictures.map((img) => img.decode().catch(() => {}))), new Promise((r) => setTimeout(r, UNVEIL.decodeWait))]);
      if (!alive) return;
      ctx.add(() => {
        const tl = gsap.timeline({
          // At rest nothing is left inline: the frames are plain frames again.
          onComplete: () => gsap.set([...frames, ...pictures, ...lines], { clearProps: "clipPath,transform,strokeDashoffset" }),
        });
        tl.to(frames, { clipPath: "inset(0% 0% 0% 0%)", duration: UNVEIL.open, ease: "power3.inOut", stagger }, 0);
        tl.to(pictures, { scale: 1, duration: UNVEIL.settle, ease: "power2.out", stagger }, 0);
        tl.to(lines, { strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut" }, stagger.amount + 0.5);
        if (seen) tl.progress(1);
        unveil.current = tl;
      });
    });
    return () => {
      alive = false;
      cancel();
      unveil.current = null;
      ctx.revert();
    };
    // Plays once per visit: later resizes re-flow the wall at rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measured]);

  let card = null;
  if (up && measured) {
    // Never wider than two thirds of the stage, so on a phone the wall stays in view around it.
    const W = Math.round(Math.min(CARD_MAX, Math.max(CARD_MIN, s * 3.6), Math.max(200, size.w * 0.66)));
    const H = W + FIELDS_H;
    const tx = left + (active % cols) * u;
    const ty = top + Math.floor(active / cols) * u;
    let x = tx + s + 14;
    if (x + W > size.w) x = tx - 14 - W;
    x = Math.min(Math.max(0, x), size.w - W);
    const y = Math.min(Math.max(0, ty + s / 2 - H / 2), Math.max(0, size.h - H));
    card = { W, x, y };
  }

  return (
    <div className="teach">
      <header className="teach-top">
        <div className="teach-crumbs">
          <Link href="/" className="teach-back">
            <Chevron />
            <span>Home</span>
          </Link>
          <span className="teach-sep" aria-hidden="true">
            /
          </span>
          <h1 className="teach-heading">Teaching</h1>
        </div>
        <p className="teach-meta">
          <span className="teach-meta__count">
            {n} student {n === 1 ? "project" : "projects"}
          </span>
          <span aria-hidden="true"> · </span>
          <span>Atelier 18, first-year studio, UAUIM Bucharest</span>
          <span aria-hidden="true"> · </span>
          <a href="https://www.instagram.com/a18.uauim/" target="_blank" rel="noopener noreferrer" className="teach-ig">
            @a18.uauim <span aria-hidden="true">↗</span>
          </a>
        </p>
      </header>

      <main className="teach-stage" ref={stage}>
        {measured && (
          <>
            <ol
              ref={wall}
              className="teach-wall"
              style={{ left, top, "--tile": `${s}px`, "--cols": cols, "--gap": `${gap}px` }}
              onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
              onFocus={() => unveil.current?.progress(1)}
              onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setActive(null)}
            >
              {items.map((p, i) => (
                <li key={p.code}>
                  <a
                    className="teach-tile"
                    data-frame
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={tileLabel(p)}
                    data-active={i === active ? "" : undefined}
                    style={p.swatch ? { background: p.swatch } : undefined}
                    {...bind(i)}
                  >
                    <Image
                      src={p.shot}
                      alt=""
                      sizes={`${s}px`}
                      quality={75}
                      // The first is what a trip waits for under its cover; the rest are on screen too.
                      priority={i === 0}
                      loading={i === 0 ? undefined : "eager"}
                      draggable={false}
                    />
                  </a>
                </li>
              ))}
            </ol>
            <svg className="teach-joints" style={{ left, top, "--joint": `${gap < GAP ? 1.5 : 2}px` }} width={wallW} height={wallH} aria-hidden="true">
              {joints.map((d) => (
                <path key={d} d={d} pathLength="1" data-joint />
              ))}
            </svg>
          </>
        )}

        {/* The title block mirrors the project that is up; the tiles are the accessible links. */}
        {card && (
          <div className="teach-card" style={{ left: card.x, top: card.y, width: card.W }} aria-hidden="true">
            <div className="teach-card__shot" style={{ height: card.W }}>
              <Image key={up.code} src={up.shot} alt="" sizes={`${CARD_MAX}px`} quality={80} priority draggable={false} />
            </div>
            <dl className="teach-fields">
              <div className="teach-field teach-field--title">
                <dt>Project</dt>
                <dd>{up.title}</dd>
              </div>
              <div className="teach-field">
                <dt>{up.students.length > 1 ? "Students" : "Student"}</dt>
                <dd>{byline(up)}</dd>
              </div>
              <div className="teach-field teach-field--pair">
                <div>
                  <dt>Exercise</dt>
                  <dd>{up.exercise ?? "—"}</dd>
                </div>
                <div>
                  <dt>Year</dt>
                  <dd>{up.year}</dd>
                </div>
              </div>
              <div className="teach-field teach-field--pair">
                <div>
                  <dt>Sheet</dt>
                  <dd className="teach-num">
                    {pad3(up.n)} / {pad3(n)}
                  </dd>
                </div>
                <div>
                  <dt>Posted</dt>
                  <dd>{up.label}</dd>
                </div>
              </div>
            </dl>
          </div>
        )}
      </main>
    </div>
  );
}
