"use client";
// The phone's lock screen slide: LiquidGlass's Slide to Confirm (app/components/liquid-glass). Slid,
// its track draws in around the thumb, which shows its check where the → key will be, and Home.jsx
// opens the page from that point: the field's ripple (opening.js) sets off from it.
// Fetched by Home.jsx only while a phone is locked, so desktops never download it.
import { useRef } from "react";
import { GlassSlideToConfirm } from "@/app/components/liquid-glass/glass-slide-to-confirm";

/** The lg slide's thumb: 48px, 4px in from the track's end. */
const THUMB = { size: 48, inset: 4 };

/** `onOpen(point)`: slid; `point` is where the thumb ends, the middle of the track's right end (client px). */
export default function Unlock({ onOpen }) {
  const box = useRef(null);

  const confirm = () => {
    const track = box.current?.querySelector('[role="slider"]')?.getBoundingClientRect();
    onOpen(track ? { x: track.right - THUMB.inset - THUMB.size / 2, y: track.top + track.height / 2 } : null);
  };

  return (
    <div ref={box}>
      <GlassSlideToConfirm size="lg" centerLabel fillClassName="bg-[#f97316] text-white" onConfirm={confirm}>
        Slide to explore
      </GlassSlideToConfirm>
    </div>
  );
}
