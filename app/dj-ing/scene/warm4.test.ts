import assert from "node:assert/strict";
import test from "node:test";
import { type ControlId, defaultControls } from "../engine/mixer-controls.ts";
import { BUTTON, BUTTONS, KNOB, KNOBS, LED, SWITCHES, WARM4, knobHitRadius, ledZ, nodeName, reach } from "./warm4.ts";

const controls = defaultControls();
const ids = Object.keys(controls) as ControlId[];

test("warm4: every control on the panel has exactly one part, and every part is a control", () => {
  const parts = [...KNOBS.map((k) => k.id), ...BUTTONS.map((b) => b.id), ...SWITCHES.map((s) => s.id)];
  assert.equal(new Set(parts).size, parts.length, "a control has two parts");
  assert.deepEqual([...parts].sort(), [...ids].sort());
  for (const k of KNOBS) assert.equal(typeof controls[k.id], "number", `${k.id} is a knob but not a number`);
  for (const b of BUTTONS) assert.equal(typeof controls[b.id], "boolean", `${b.id} is a button but not on/off`);
  for (const s of SWITCHES) assert.ok(s.values.includes(controls[s.id] as never), `${s.id} starts at ${String(controls[s.id])}, not one of its positions`);
  for (const s of SWITCHES) assert.equal(s.values.length, s.offsets.length);
  assert.equal(nodeName("knob", "ch2.bass"), "knob_ch2_bass");
});

test("warm4: nothing overlaps, and everything stays on the faceplate", () => {
  const spots = [...KNOBS, ...BUTTONS, ...SWITCHES];
  const halfW = WARM4.panel.width / 2;
  const halfD = WARM4.depth / 2;
  for (const s of spots) {
    const r = reach(s);
    assert.ok(Math.abs(s.x) + r < halfW, `${s.id} runs off the panel's side`);
    assert.ok(Math.abs(s.z) + r < halfD, `${s.id} runs off the panel's front or back`);
  }
  for (let i = 0; i < spots.length; i++)
    for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i];
      const b = spots[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(d > reach(a) + reach(b), `${a.id} and ${b.id} overlap (${d.toFixed(1)} mm apart)`);
    }
});

test("warm4: knob hit areas are generous but never take a neighbour's", () => {
  for (const k of KNOBS) {
    const r = knobHitRadius(k);
    assert.ok(r >= KNOB[k.size].skirt / 2, `${k.id}: hit smaller than the knob`);
    for (const o of KNOBS) {
      if (o === k) continue;
      const d = Math.hypot(o.x - k.x, o.z - k.z);
      assert.ok(r + knobHitRadius(o) <= d, `${k.id} and ${o.id}: hit areas overlap`);
    }
    for (const o of [...BUTTONS, ...SWITCHES]) {
      const d = Math.hypot(o.x - k.x, o.z - k.z);
      assert.ok(r + reach(o) <= d, `${k.id}'s hit area covers ${o.id}`);
    }
  }
  // the big ones reach past their printed dots
  for (const k of KNOBS.filter((k) => k.size === "l")) assert.ok(knobHitRadius(k) > KNOB.l.dots);
  assert.ok(BUTTON.down < BUTTON.height);
});

test("warm4: twelve LEDs a column, bottom towards the DJ, one per printed step", () => {
  assert.equal(LED.count, 12);
  assert.ok(ledZ(0) > ledZ(11), "the first LED is the one nearest the DJ");
  assert.ok(Math.abs(ledZ(11) - ledZ(0) - 11 * LED.step) < 1e-9);
  assert.ok(LED.size[1] < Math.abs(LED.step), "LEDs touch");
});
