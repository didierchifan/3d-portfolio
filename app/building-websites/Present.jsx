"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";

const num = (i) => String(i + 1).padStart(2, "0");

// The preview takes about 7/12 of the screen on desktop; on phones the rows' own pictures run full width,
// and the hidden preview asks for the same size so the two share one download.
const PREVIEW_SIZES = "(max-width: 767px) 100vw, 56vw";

/**
 * Which site is "up". A mouse hover or a keyboard focus brings one up; a click opens it. Keyboard focus
 * switches without motion. Touch has no hover, so the first tap brings a site up and the second opens it.
 */
function useActive() {
  const [active, setActiveState] = useState(0);
  const [instant, setInstant] = useState(false);
  const activeRef = useRef(0);
  const press = useRef({ type: "mouse", wasActive: true });

  const setActive = useCallback((i, fromKeyboard = false) => {
    activeRef.current = i;
    setInstant(fromKeyboard);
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
        if (e.currentTarget.matches(":focus-visible")) setActive(i, true);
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

  return { active, instant, bind };
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * /building-websites: the names carry the page. One large preview rolls to whichever site is up, and a small
 * needle, the time axis's own, marks it in the list.
 */
export default function Present({ projects }) {
  const { active, instant, bind } = useActive();
  const up = projects[active];

  return (
    <div className="present" style={{ "--present-active": active }} data-instant={instant ? "" : undefined}>
      <header className="present-top">
        <div className="present-crumbs">
          <Link href="/" className="present-back">
            <Chevron />
            <span>Home</span>
          </Link>
          <span className="present-sep" aria-hidden="true">
            /
          </span>
          <h1 className="present-heading">Present</h1>
        </div>
      </header>

      <main className="present-stage">
        <div className="present-index">
          <span className="present-needle" aria-hidden="true" />
          <ol className="present-list">
            {projects.map((p, i) => (
              <li key={p.id} className="present-row" data-active={i === active ? "" : undefined}>
                <a className="present-link" href={p.url} target="_blank" rel="noopener noreferrer" {...bind(i)}>
                  <span className="present-num" aria-hidden="true">
                    {num(i)}
                  </span>
                  <span className="present-name">{p.name}</span>
                  <span className="present-meta">
                    {p.kind} · {p.year}
                    <span className="present-sr">, opens {p.domain} in a new tab</span>
                  </span>
                  <Image className="present-thumb" src={p.shot} alt="" sizes="100vw" quality={80} style={{ background: p.swatch }} />
                </a>
              </li>
            ))}
          </ol>
        </div>

        {/* A pointer shortcut to the site that is up; the rows are the accessible links. */}
        <div className="present-preview" aria-hidden="true">
          <a className="present-frame" href={up.url} target="_blank" rel="noopener noreferrer" tabIndex={-1}>
            <span className="present-reel">
              {projects.map((p, i) => (
                <Image
                  key={p.id}
                  className="present-shot"
                  src={p.shot}
                  alt=""
                  sizes={PREVIEW_SIZES}
                  quality={80}
                  // The first is what the time travel waits for under its cover; the rest are already
                  // loaded when the reel rolls to them.
                  priority={i === 0}
                  loading={i === 0 ? undefined : "eager"}
                  style={{ background: p.swatch }}
                />
              ))}
            </span>
          </a>
          <div className="present-caption">
            <span className="present-reel">
              {projects.map((p) => (
                <span key={p.id} className="present-cap">
                  <span className="present-line">{p.line}</span>
                  <span className="present-domain">
                    {p.domain} <span className="present-arrow">↗</span>
                  </span>
                </span>
              ))}
            </span>
          </div>
        </div>
      </main>

      {/* Phones scroll under the time axis: the page fades out beneath it, as the room does. */}
      <div className="present-fade" aria-hidden="true" />
    </div>
  );
}
