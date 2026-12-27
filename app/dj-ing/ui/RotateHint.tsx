import "./rotate-hint.css";

/**
 * On a phone held upright the booth (two turntables and a mixer side by side) has no room: this covers
 * it and asks for the phone to be turned. Pure CSS decides when it shows, so it is right on the first
 * paint and needs no JavaScript; turning the phone takes it away.
 */
export default function RotateHint() {
  return (
    <div className="dj-rotate" role="alert" aria-live="polite">
      <div className="dj-rotate__card">
        <svg className="dj-rotate__phone" viewBox="0 0 64 64" aria-hidden="true">
          <g className="dj-rotate__device">
            <rect x="21" y="8" width="22" height="40" rx="4" />
            <line x1="29" y1="43" x2="35" y2="43" />
          </g>
          <path className="dj-rotate__arrow" d="M48 46a18 18 0 0 1-14 10m0 0 4-4m-4 4 5 2" />
        </svg>
        <p className="dj-rotate__title">Turn your phone sideways</p>
        <p className="dj-rotate__text">The booth needs the width of two turntables and a mixer.</p>
      </div>
    </div>
  );
}
