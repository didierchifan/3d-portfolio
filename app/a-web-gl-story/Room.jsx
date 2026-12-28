"use client";

import Head from "next/head";
import Link from "next/link";

import { useState } from "react";

import { Canvas } from "@react-three/fiber";
import { NoToneMapping } from "three";

import Experience from "../isometric-room/Experience";
import Navigation from "../isometric-room/components/NavBar";

import LoadingScreen from "../isometric-room/components/LoadingScreen";
import useMediaQuery from "../isometric-room/components/useQuery";
import MobileNavBar from "../isometric-room/components/MobileNavBar";
import MobileNavTopBar from "../isometric-room/components/MobileNavTopBar";

import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/react";

import AmbientSound from "../isometric-room/components/AmbientSound";
import TravelReady from "../components/time-travel/TravelReady";
import { inPreview } from "../components/time-travel/ready";
import DartsHud from "../isometric-room/darts/LazyDartsHud";
import { useDarts } from "../isometric-room/darts/store";

export default function Room() {
  // @TODO Add an useEffect withouth a dependency so that you render the loading component once.
  // however if you come back to the homepage and this renders again, you can always set a session storage variable and check it

  const isMobile = useMediaQuery("(max-width: 768px)");
  const playingDarts = useDarts((s) => s.active);

  return (
    <>
      {/* <AmbientSound /> */}
      <Head>
        <link rel="icon" href="/favicon.png" />
      </Head>
      {/* <LoadingScreen /> */}
      {/* wrapper div */}

      {/* the homepage's Mac loads this page in its screen before the trip comes: that one isn't a visit */}
      <SpeedInsights beforeSend={notInPreview} />
      <Analytics beforeSend={notInPreview} />

      <div className="room flex flex-col md:flex-row h-screen">
        {isMobile ? <MobileNavTopBar /> : <></>}
        {isMobile ? <MobileNavBar /> : <Navigation />}
        <div className="flex-grow relative">
          {/* the way back to the homepage, like every other era's */}
          <header className="room-top" data-hidden={playingDarts ? "" : undefined}>
            <Link href="/" className="room-back" tabIndex={playingDarts ? -1 : undefined}>
              <Chevron />
              <span>Home</span>
            </Link>
            <span className="room-sep" aria-hidden="true">
              /
            </span>
            <h1 className="room-heading">A WebGL Story</h1>
          </header>
          <Canvas
            gl={{ toneMapping: NoToneMapping }}
            shadows
            orthographic
            style={{
              // width: "100%",
              height: "100%",
            }}
            camera={{
              fov: 45,
              near: 0.1,
              far: 100,
              position: [-2.5, 1, 2.5],
              zoom: isMobile ? 60 : 200,
            }}
          >
            {/* Under a time travel's cover, the room mounts once the year holds still, then tells the travel it has drawn. */}
            <TravelReady>
              <Experience />
            </TravelReady>
          </Canvas>
          {/* The room fades into the dark under the time axis, so the axis always reads on ink. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0"
            style={{
              height: "calc(var(--time-axis-h, 0px) + 28px)",
              background: "linear-gradient(to bottom, rgb(24 24 24 / 0), #181818 55%)",
            }}
          />
          {/* score, darts and controls while playing the dartboard */}
          <DartsHud />
        </div>

        {isMobile ? (
          <></>
        ) : (
          <div
            // sits above the time axis
            style={{ right: "1.25rem", bottom: "calc(var(--time-axis-h, 0px) + 0.5rem)" }}
            className="fixed w-36 h-20 right-10 rounded-md text-xs text-justify"
          >
            <p>
              Build with Next.js, React Three Fiber and Blender 3D model: Didier
              Chifan Sound: Vincent Iulian{" "}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

const notInPreview = (event) => (inPreview() ? null : event);

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
