"use client";

import "./mixer-panel.css";
import { useEffect, useReducer, useRef } from "react";
import type { MixerConfig } from "@/app/dj-ing/engine/mixer-config";
import {
  CHANNELS,
  CHANNEL_INPUTS,
  CHANNEL_METER_DB,
  type Channel,
  type ControlId,
  DECK_CHANNEL,
  MAIN_METER_DB,
  METER,
  type MeterSource,
  type MixerControls,
  VISUAL_ONLY,
  defaultControls,
  knobReading,
} from "@/app/dj-ing/engine/mixer-controls";
import type { MixerHandle } from "@/app/dj-ing/engine/mixer-handle";
import Knob from "./Knob";
import Leds, { type LedsApi } from "./Leds";

/** What the bench drives the mixer panel with: the meters, once per frame, at the moment being heard. */
export type MixerApi = { frame: (levels: Float32Array | null) => void };

type Props = { mixer: MixerHandle; config: MixerConfig; register: (api: MixerApi | null) => void };

type KnobId = { [K in ControlId]: MixerControls[K] extends number ? K : never }[ControlId];
type ButtonId = { [K in ControlId]: MixerControls[K] extends boolean ? K : never }[ControlId];

const DEFAULTS = defaultControls();
const INPUT_LABEL = { phono: "PH", line: "LINE", mic: "MIC" } as const;
const METER_SOURCES: MeterSource[] = ["house", "mix", "booth"];
const DECK_ON: Partial<Record<Channel, string>> = { [DECK_CHANNEL[0]]: "Deck A", [DECK_CHANNEL[1]]: "Deck B" };
const SUB_LEDS = ["green", "amber", "red"] as const;

/**
 * The Ecler WARM4 laid out as on its panel (manual, "Panel functions"): four channel strips, the main
 * meter, the FX and subharmonic sections, the outputs, the isolator, and the four channel volumes along the
 * front. No crossfader. Buttons are React state; knobs and LEDs are written straight into the DOM.
 */
export default function MixerPanel({ mixer, config, register }: Props) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(
    () =>
      mixer.subscribe((id) => {
        if (id !== "headphones" && typeof mixer.controls[id] !== "number") refresh();
      }),
    [mixer]
  );

  const channelLeds = useRef<(LedsApi | null)[]>([]);
  const mainLeds = useRef<(LedsApi | null)[]>([]);
  const limiter = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let shown = "";
    register({
      frame(levels) {
        if (!levels) return;
        CHANNELS.forEach((_, i) => channelLeds.current[i]?.set(levels[METER.channel + i]));
        const source = mixer.controls.meter;
        const [l, r] = source === "house" ? [METER.houseL, METER.houseR] : source === "booth" ? [METER.boothL, METER.boothR] : [METER.mixL, METER.mixR];
        mainLeds.current[0]?.set(levels[l]);
        mainLeds.current[1]?.set(levels[r]);
        const gain = levels[METER.limiter];
        const text = gain > -0.05 ? "not touching the sound" : `${gain.toFixed(1)} dB`;
        if (text !== shown && limiter.current) {
          limiter.current.textContent = text;
          shown = text;
        }
      },
    });
    return () => register(null);
  }, [mixer, register]);

  const c = mixer.controls;

  const knob = (id: KnobId, label: string, name: string, size: "s" | "m" | "l" = "m") => (
    <Knob
      label={label}
      name={name}
      value={c[id]}
      // a double-click must never silence a channel
      defaultValue={/^ch\d\.volume$/.test(id) ? null : DEFAULTS[id]}
      onChange={(p) => mixer.set(id, p)}
      read={(p) => knobReading(id, p, config)}
      size={size}
      dim={VISUAL_ONLY.has(id)}
    />
  );

  const button = (id: ButtonId, label: string, name: string, tone: "led" | "plain" = "led") => (
    <button
      type="button"
      className={`mx-button mx-button--${tone}${VISUAL_ONLY.has(id) ? " mx-button--dim" : ""}`}
      aria-pressed={c[id]}
      aria-label={name}
      onClick={() => mixer.set(id, !c[id])}
    >
      {label}
    </button>
  );

  return (
    <section className="mx" aria-label="Mixer: Ecler WARM4">
      <header className="mx-head">
        <h2>WARM4</h2>
        <span className="mx-hint">No crossfader: blend with the channel knobs.</span>
      </header>

      <div className="mx-body">
        {CHANNELS.map((n, i) => (
          <div key={n} className="mx-ch" role="group" aria-label={`Channel ${n}${DECK_ON[n] ? `, ${DECK_ON[n]}` : ""}`}>
            <div className="mx-ch__head">
              <strong>{n}</strong>
              <span>{DECK_ON[n] ?? "empty"}</span>
            </div>
            <div className="mx-switch" role="group" aria-label={`Channel ${n} input`}>
              {CHANNEL_INPUTS[n].map((source) => (
                <button key={source} type="button" aria-pressed={c[`ch${n}.input`] === source} onClick={() => mixer.set(`ch${n}.input`, source)}>
                  {INPUT_LABEL[source]}
                </button>
              ))}
            </div>
            {knob(`ch${n}.trim`, "TRIM", `Channel ${n} trim`, "s")}
            <div className="mx-ch__eq">
              <Leds
                ref={(api) => {
                  channelLeds.current[i] = api;
                }}
                scale={CHANNEL_METER_DB}
                ticks
              />
              <div className="mx-ch__tone">
                {knob(`ch${n}.high`, "HIGH", `Channel ${n} high`)}
                {knob(`ch${n}.mid`, "MID", `Channel ${n} mid`)}
                {knob(`ch${n}.bass`, "BASS", `Channel ${n} bass`)}
              </div>
            </div>
            {button(`ch${n}.sub`, "SUB", `Channel ${n} subharmonic`)}
            <div className="mx-ch__fx">
              <button
                type="button"
                className="mx-toggle mx-button--dim"
                aria-pressed={c[`ch${n}.fxPost`]}
                aria-label={`Channel ${n} FX send after the fader`}
                onClick={() => mixer.set(`ch${n}.fxPost`, !c[`ch${n}.fxPost`])}
              >
                {c[`ch${n}.fxPost`] ? "POST" : "PRE"}
              </button>
              {knob(`ch${n}.fxSend`, "SEND FX", `Channel ${n} FX send`, "s")}
            </div>
            {button(`ch${n}.pfl`, "PFL", `Channel ${n} PFL`)}
          </div>
        ))}

        {/* the master columns run the full height, beside the isolator and the volumes, as on the panel */}
        <div className="mx-master">
          <div className="mx-column">
            <div className="mx-main-meter">
              <Leds
                ref={(api) => {
                  mainLeds.current[0] = api;
                }}
                scale={MAIN_METER_DB}
              />
              <Leds
                ref={(api) => {
                  mainLeds.current[1] = api;
                }}
                scale={MAIN_METER_DB}
                ticks
              />
            </div>
            <div className="mx-switch mx-switch--stack" role="group" aria-label="Main meter shows">
              {METER_SOURCES.map((source) => (
                <button key={source} type="button" aria-pressed={c.meter === source} onClick={() => mixer.set("meter", source)}>
                  {source.toUpperCase()}
                </button>
              ))}
            </div>
            {button("fx.pfl", "FX PFL", "FX return PFL")}
            {knob("fx.return", "FX RETURN", "FX return level", "s")}
          </div>
          <div className="mx-sub" role="group" aria-label="Analogue subharmonic synthesizer">
            {knob("sub.frequency", "FREQUENCY", "Subharmonic frequency", "s")}
            <div className="mx-sub__leds" aria-hidden="true">
              {SUB_LEDS.map((tone) => (
                <span key={tone} className="mx-led" data-tone={tone} data-on="0" />
              ))}
            </div>
            {knob("sub.level", "LEVEL", "Subharmonic level", "s")}
            {button("sub.on", "ON", "Subharmonic on")}
          </div>
        </div>

        <div className="mx-out">
          <div className="mx-column">
            {knob("house", "HOUSE", "House level")}
            {knob("booth", "BOOTH", "Booth level", "s")}
            {button("booth.mono", "L+R", "Booth mono")}
            {knob("booth.balance", "BALANCE", "Booth balance", "s")}
          </div>
          <div className="mx-column mx-column--phones">
            {knob("phones.source", "SOURCE", "Headphones source, PFL to MIX")}
            {knob("phones.volume", "VOLUME", "Headphones volume")}
          </div>
          <span className="mx-jack" aria-hidden="true" />
        </div>

        {/* BASS, MID and HIGH sit on the lines between channels 1|2, 2|3 and 3|4; ON over channel 4 */}
        <div className="mx-iso" role="group" aria-label="Isolator">
          <span className="mx-iso__title">ISOLATOR</span>
          <span className="mx-iso__brand" aria-hidden="true">
            WARM4
          </span>
          <svg className="mx-iso__curves" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
            <path d="M12 8H32C35 8 37 14 40 36" />
            <path d="M35 36C38 14 40 8 43 8H57C60 8 62 14 65 36" />
            <path d="M60 36C63 14 65 8 68 8H88" />
          </svg>
          <span className="mx-iso__mark" style={{ left: "25%" }} aria-hidden="true">
            0dB
          </span>
          <span className="mx-iso__mark" style={{ left: "37.5%" }} aria-hidden="true">
            300Hz
          </span>
          <span className="mx-iso__mark" style={{ left: "50%" }} aria-hidden="true">
            0dB
          </span>
          <span className="mx-iso__mark" style={{ left: "62.5%" }} aria-hidden="true">
            4000Hz
          </span>
          <span className="mx-iso__mark" style={{ left: "75%" }} aria-hidden="true">
            0dB
          </span>
          <div className="mx-iso__knob mx-iso__knob--bass">{knob("iso.bass", "BASS", "Isolator bass", "l")}</div>
          <div className="mx-iso__knob mx-iso__knob--mid">{knob("iso.mid", "MID", "Isolator mid", "l")}</div>
          <div className="mx-iso__knob mx-iso__knob--high">{knob("iso.high", "HIGH", "Isolator high", "l")}</div>
          <div className="mx-iso__on">{button("iso.on", "ON", "Isolator on")}</div>
        </div>

        <div className="mx-volumes">
          {CHANNELS.map((n) => (
            <div key={n}>{knob(`ch${n}.volume`, `CHANNEL ${n}`, `Channel ${n} volume`, "l")}</div>
          ))}
        </div>
      </div>

      <p className="mx-foot">
        Safety limiter: <span ref={limiter} className="mx-num" />
      </p>
    </section>
  );
}
