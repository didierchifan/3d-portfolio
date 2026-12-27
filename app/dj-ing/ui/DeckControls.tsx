"use client";

import { useEffect, useReducer } from "react";
import { DISC } from "@/app/dj-ing/engine/groove";
import { ARM } from "@/app/dj-ing/input/arm";
import type { DeckController, HeardDeck } from "@/app/dj-ing/input/deck-controller";
import { formatPitch } from "@/app/dj-ing/input/fader";

type Props = {
  name: "A" | "B";
  controller: DeckController;
  /** The deck as heard now, for the arm. */
  heard: () => HeardDeck;
  /**
   * The pitch fader's value in %. Without it (modes 1 and 2) the fader reads as the hardware does: where it
   * sits on its printed scale, to half a mark.
   */
  pitchReadout?: boolean;
};

/** The fader on its printed scale (±8 at the ends whatever the range), to the nearest half mark. */
function scaleReading(position: number, range: 8 | 16): { value: number; text: string } {
  const value = Math.round(position * 8 * 2) / 2;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return { value, text: `${sign}${Math.abs(value)} on the scale${range === 16 ? " (×2)" : ""}` };
}

/**
 * Every control of one turntable as a real HTML control, for the keyboard and screen readers. They drive
 * the same controller as the 3D deck. The panel stays out of sight until one of its controls has focus
 * (Tab into it), then shows on its deck's side of the screen.
 */
export default function DeckControls({ name, controller, heard, pitchReadout = true }: Props) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => controller.subscribe(refresh), [controller]);
  const sw = controller.switches;
  const pitch = controller.pitch;
  const lowest = 0 - sw.fader.range;
  const deck = `Deck ${name}`;

  const held = (button: 33 | 45) => ({
    onKeyDown: (e: React.KeyboardEvent) => {
      if ((e.key === " " || e.key === "Enter") && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        controller.pressSpeed(button, true);
      }
    },
    onKeyUp: (e: React.KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") controller.pressSpeed(button, false);
    },
    onPointerDown: () => controller.pressSpeed(button, true),
    onPointerUp: () => controller.pressSpeed(button, false),
    onPointerLeave: () => controller.pressSpeed(button, false),
  });

  const onPitchKey = (e: React.KeyboardEvent) => {
    const steps = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[e.key];
    if (!steps) return;
    e.preventDefault();
    e.stopPropagation();
    controller.stepPitch(steps);
  };

  const onArmKey = (e: React.KeyboardEvent) => {
    // up / right moves the stylus outwards, towards the edge; down / left inwards
    const mm = { ArrowUp: 0.5, ArrowRight: 0.5, ArrowDown: -0.5, ArrowLeft: -0.5, PageUp: 5, PageDown: -5 }[e.key];
    if (!mm) return;
    e.preventDefault();
    e.stopPropagation();
    controller.nudgeArm(mm);
    refresh();
  };

  const scale = scaleReading(sw.fader.position, sw.fader.range);
  const pitchText = sw.fader.reset ? "reset on" : pitchReadout ? formatPitch(pitch) : scale.text;

  const radius = controller.armRadius;
  const armText = controller.needleDown
    ? "in the groove"
    : radius > DISC.edge
      ? radius >= ARM.restRadius - 6
        ? "on its rest"
        : "off the record"
      : `over the record, ${radius.toFixed(1)} mm from the spindle`;

  return (
    <div className={`dj-a11y dj-a11y--${name}`} role="group" aria-label={`${deck} controls`}>
      <button type="button" aria-pressed={sw.power} onClick={() => controller.togglePower()}>
        {deck} power
      </button>
      <button type="button" onClick={() => controller.toggleRun(performance.now())} disabled={!sw.power}>
        Start / stop
      </button>
      <button type="button" aria-pressed={sw.speed === 33 || sw.speed === 78} {...held(33)}>
        33
      </button>
      <button type="button" aria-pressed={sw.speed === 45 || sw.speed === 78} {...held(45)}>
        45
      </button>
      <div
        className="dj-a11y__slider"
        role="slider"
        tabIndex={0}
        aria-label={`${deck} pitch`}
        aria-orientation="vertical"
        aria-valuemin={pitchReadout ? lowest : -8}
        aria-valuemax={pitchReadout ? sw.fader.range : 8}
        aria-valuenow={pitchReadout ? Math.round(pitch * 10000) / 100 : scale.value}
        aria-valuetext={pitchText}
        onKeyDown={onPitchKey}
      >
        Pitch {pitchText}
      </div>
      <button type="button" aria-pressed={sw.fader.range === 16} onClick={() => controller.toggleRange()}>
        Range ×2 (±16%)
      </button>
      <button type="button" aria-pressed={sw.fader.reset} onClick={() => controller.toggleReset()}>
        Pitch reset
      </button>
      <button type="button" aria-pressed={sw.cueUp} onClick={() => controller.toggleCue(heard())}>
        Cue lever {sw.cueUp ? "up" : "down"}
      </button>
      <div
        className="dj-a11y__slider"
        role="slider"
        tabIndex={0}
        aria-label={`${deck} arm position (raise the cue lever first)`}
        aria-valuemin={ARM.innerRadius}
        aria-valuemax={ARM.restRadius}
        aria-valuenow={Math.round(radius * 10) / 10}
        aria-valuetext={armText}
        onKeyDown={onArmKey}
      >
        Arm {armText}
      </div>
      <button type="button" onClick={() => controller.returnArm(heard())}>
        Arm to rest
      </button>
      <button type="button" aria-pressed={sw.stylusLight} onClick={() => controller.toggleStylusLight()}>
        Stylus light
      </button>
    </div>
  );
}
