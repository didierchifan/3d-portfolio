"use client";

import { forwardRef } from "react";
import type { DeckView } from "@/app/dj-ing/engine/engine";
import { DISC } from "@/app/dj-ing/engine/groove";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import { PLATTER_RADIUS, type PlatterGesture, zoneAt } from "@/app/dj-ing/input/platter";

/** Half the canvas covers this many mm, so the dotted rim fits with a margin. */
const VIEW_MM = 172;
/** Where the stylus sits, seen from above: up and to the right of the spindle. */
const NEEDLE_ANGLE = -Math.PI / 4;
export const PLATTER_PX = 300;

type Props = {
  gesture: React.MutableRefObject<PlatterGesture | null>;
  hasRecord: boolean;
  label: string;
};

/**
 * A turntable seen from above, to put a hand on: the record to hold, drag and scratch; the platter's
 * dotted edge to brake or push; the label to push. Drawn every frame by drawPlatter from the deck's view.
 */
const Platter2D = forwardRef<HTMLCanvasElement, Props>(function Platter2D({ gesture, hasRecord, label }, ref) {
  const locate = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    const mmPerPx = VIEW_MM / (rect.width / 2);
    return { radius: Math.hypot(x, y) * mmPerPx, angle: Math.atan2(y, x) };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (!g || g.active) return;
    const { radius, angle } = locate(e);
    const zone = zoneAt(radius, hasRecord);
    if (!zone) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    g.down(zone, angle);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (!g?.active) return;
    // every coalesced sample, so a fast scratch keeps its shape
    const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const events = samples.length ? samples : [e.nativeEvent];
    const rect = e.currentTarget.getBoundingClientRect();
    for (const sample of events) {
      const x = sample.clientX - rect.left - rect.width / 2;
      const y = sample.clientY - rect.top - rect.height / 2;
      g.move(Math.atan2(y, x), sample.timeStamp);
    }
  };

  const onPointerUp = () => gesture.current?.up();

  return (
    <canvas
      ref={ref}
      className="bench-platter"
      width={PLATTER_PX * 2}
      height={PLATTER_PX * 2}
      style={{ width: PLATTER_PX, height: PLATTER_PX }}
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
});

export default Platter2D;

type Scene = { view: DeckView | null; record: VinylRecord | null; armRadius: number; touching: string | null };

export function drawPlatter(canvas: HTMLCanvasElement, { view, record, armRadius, touching }: Scene): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  const k = size / 2 / VIEW_MM;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);

  // platter and its dotted rim
  ctx.save();
  ctx.rotate(view?.thetaP ?? 0);
  ctx.fillStyle = touching === "edge" ? "#3a3a3a" : "#2b2b2b";
  ctx.beginPath();
  ctx.arc(0, 0, PLATTER_RADIUS * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#9a978f";
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 160 * k, Math.sin(a) * 160 * k, (i % 10 === 0 ? 2.4 : 1.3) * k, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (record) {
    ctx.save();
    ctx.rotate(view?.thetaR ?? 0);
    ctx.fillStyle = "#0e0e0e";
    ctx.beginPath();
    ctx.arc(0, 0, DISC.edge * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    for (let r = DISC.musicStart; r > DISC.label + 4; r -= 5) {
      ctx.beginPath();
      ctx.arc(0, 0, r * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = touching === "label" ? "#fff" : record.labelColor;
    ctx.beginPath();
    ctx.arc(0, 0, DISC.label * k, 0, Math.PI * 2);
    ctx.fill();
    // a strip of tape on the label, the way DJs mark the first beat, so the record's turning shows
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(30 * k, -2.5 * k, 18 * k, 5 * k);
    ctx.fillStyle = "#181818";
    ctx.textAlign = "center";
    const title = record.title.toUpperCase();
    ctx.font = `600 ${10 * k}px Inter, system-ui, sans-serif`;
    // shrink a long title to the label's width at that height
    const room = 68 * k;
    const width = ctx.measureText(title).width;
    if (width > room) ctx.font = `600 ${(10 * k * room) / width}px Inter, system-ui, sans-serif`;
    ctx.fillText(title, 0, -20 * k);
    ctx.font = `500 ${7 * k}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${record.rpm} RPM`, 0, 28 * k);
    ctx.restore();
  }

  // spindle
  ctx.fillStyle = "#c8c6c0";
  ctx.beginPath();
  ctx.arc(0, 0, 3.6 * k, 0, Math.PI * 2);
  ctx.fill();

  // the stylus: filled when it's in the groove, a ring where the arm hovers
  const down = Boolean(view?.needle && view.radius !== null);
  const r = down ? (view!.radius as number) : armRadius;
  const x = Math.cos(NEEDLE_ANGLE) * r * k;
  const y = Math.sin(NEEDLE_ANGLE) * r * k;
  ctx.lineWidth = 2 * k;
  ctx.strokeStyle = "#f97316";
  ctx.fillStyle = "#f97316";
  ctx.beginPath();
  ctx.arc(x, y, 3.2 * k, 0, Math.PI * 2);
  if (down) ctx.fill();
  else ctx.stroke();
}
