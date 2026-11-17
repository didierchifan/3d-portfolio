"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const SITE = "https://www.punctoranj.ro/";

/** The width the site lays itself out at in a desktop frame, before it is scaled to fit: a laptop's view. */
const DESKTOP_W = 1280;
/** A frame narrower than this shows the site's own phone layout, at full size. */
const NATIVE_BELOW = 600;

/** The iframe's own viewport, and the scale that fits it to the frame. */
function fit(w, h) {
  const scale = w < NATIVE_BELOW ? 1 : Math.min(1, w / DESKTOP_W);
  return { scale, w: w / scale, h: h / scale };
}

/** Written as a drawing's scale: one unit in the frame is this many on the site. */
const scaleLabel = (scale) => `1 : ${Number((1 / scale).toFixed(2))}`;

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * /punctoranj: the studio's website, live, laid out as a drawing sheet. The site is the drawing; the
 * strip beside it (under it on smaller screens) is the title block that says what it is.
 */
export default function Punctoranj({ year }) {
  const frame = useRef(null);
  const [view, setView] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setView(fit(width, height));
    });
    ro.observe(frame.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="ranj" data-loaded={loaded ? "" : undefined}>
      <header className="ranj-top">
        <div className="ranj-crumbs">
          <Link href="/" className="ranj-back">
            <Chevron />
            <span>Home</span>
          </Link>
          <span className="ranj-sep" aria-hidden="true">
            /
          </span>
          <h1 className="ranj-heading">PUNCTORANJ</h1>
        </div>
      </header>

      <main className="ranj-stage">
        <div className="ranj-sheet">
          <div className="ranj-frame" ref={frame}>
            {/* While the site loads: its own orange dot, small. */}
            <span className="ranj-dot" aria-hidden="true" />
            {view && (
              <iframe
                className="ranj-site"
                src={SITE}
                title="punctoranj.ro, my architecture studio's website, live"
                style={{ width: view.w, height: view.h, transform: `scale(${view.scale})` }}
                // Everything the site needs, but it can't navigate this page away.
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-to-custom-protocols"
                referrerPolicy="strict-origin-when-cross-origin"
                onLoad={() => setLoaded(true)}
              />
            )}
          </div>

          <aside className="ranj-block" aria-label="About this website">
            <dl className="ranj-fields">
              <div className="ranj-field ranj-field--title">
                <dt>Architecture studio</dt>
                <dd>PUNCTORANJ</dd>
              </div>
              <div className="ranj-field ranj-field--note">
                <dt>Note</dt>
                <dd>
                  PUNCTORANJ is my architecture studio, and this is its website, live. Scroll it, open a project,
                  look around. The name is Romanian for “orange dot”.
                </dd>
              </div>
              <div className="ranj-field ranj-field--site">
                <dt>Website</dt>
                <dd>
                  <a className="ranj-link" href={SITE} target="_blank" rel="noopener noreferrer">
                    punctoranj.ro <span className="ranj-arrow" aria-hidden="true">↗</span>
                    <span className="ranj-sr">, opens in a new tab</span>
                  </a>
                </dd>
              </div>
              <div className="ranj-field ranj-field--year">
                <dt>Year</dt>
                <dd className="ranj-num">2021</dd>
              </div>
              <div className="ranj-field ranj-field--scale">
                <dt>Scale</dt>
                <dd className="ranj-num">{view ? scaleLabel(view.scale) : "—"}</dd>
              </div>
            </dl>
            <p className="ranj-copy">
              <small>© 2021–{year} PUNCTORANJ. All rights reserved.</small>
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}
