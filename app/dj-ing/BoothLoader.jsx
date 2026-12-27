"use client";

import dynamic from "next/dynamic";

/**
 * The booth is WebGL and Web Audio from its first render: never on the server, and its code is a chunk of
 * its own, fetched only when this page renders. Until it arrives the page is the booth's dark room.
 */
const DjIng = dynamic(() => import("./DjIng"), { ssr: false, loading: () => <div className="dj-page" aria-busy="true" /> });

export default function BoothLoader() {
  return <DjIng />;
}
