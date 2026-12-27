"use client";

import Link from "next/link";
import mixer from "./engine/mixer.json";
import physics from "./engine/physics.json";
import { RECORDS } from "./records/manifest";
import DjBooth from "./ui/DjBooth";

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * 2024 on the time axis: the booth, with the way home every era has. The physics and the mixer are the
 * lab's saved files (saving in /lab/dj is shipping); the records are the manifest's.
 */
export default function DjIng() {
  return (
    <div className="dj-page">
      <DjBooth
        physics={physics}
        mixer={mixer}
        records={RECORDS}
        probe={process.env.NODE_ENV === "development"}
        heading={
          <div className="booth-crumbs">
            <Link href="/" className="booth-crumbs__back">
              <Chevron />
              <span>Home</span>
            </Link>
            <span className="booth-crumbs__sep" aria-hidden="true">
              /
            </span>
            <h1 className="booth-crumbs__heading">DJ-ing</h1>
          </div>
        }
      />
    </div>
  );
}
