// The crate holds its records: inside the walls, clear of each other, opened at any record, the held-up one clear of the box.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CRATE, CRATE_AT, FLIP, INNER, PRESENTED, SLEEVE, SPACE, bottomOf, sleeveCorners, slotPose } from "./crate-layout.ts";
import { MK7 } from "./mk7.ts";
import { WARM4 } from "./warm4.ts";

/** Where a sleeve's plane is (z) at height h over the floor. */
const zAt = (index: number, count: number, open: number, h: number) => {
  const pose = slotPose(index, count, open);
  return bottomOf(pose) + h * Math.tan(pose.tilt);
};

test("opened at any record, from 1 to 24 records, every sleeve is inside the crate and none goes through another", () => {
  const wallH = CRATE.back - CRATE.floor;
  const frontH = CRATE.front - CRATE.floor;
  for (let count = 1; count <= 24; count++) {
    for (let open = 0; open < count; open++) {
      for (let i = 0; i < count; i++) {
        const pose = slotPose(i, count, open);
        const where = `record ${i} of ${count}, open at ${open}`;
        const bottom = bottomOf(pose);
        assert.ok(bottom > INNER.back && bottom < INNER.front, `${where}: on the floor`);
        for (const c of sleeveCorners(pose)) assert.ok(Math.abs(c.x) <= INNER.x - 5, `${where}: clear of the sides`);
        if (i >= open) {
          assert.equal(pose.tilt, -CRATE.lean, `${where}: leaning back`);
          assert.ok(zAt(i, count, open, wallH) >= INNER.back, `${where}: clears the back wall`);
        } else {
          assert.equal(pose.tilt, FLIP, `${where}: flipped forward`);
          assert.ok(zAt(i, count, open, frontH) <= INNER.front, `${where}: clears the front wall`);
        }
        // neighbours: same lean, a sleeve's thickness apart at least; the open one parts from the pile
        if (i + 1 < count) {
          const next = slotPose(i + 1, count, open);
          const gap = bottom - bottomOf(next);
          const same = next.tilt === pose.tilt;
          if (same) assert.ok(gap * Math.cos(pose.tilt) >= SPACE.min * Math.cos(pose.tilt) - 1e-9 && gap >= SLEEVE.thickness, `${where}: ${gap.toFixed(2)} mm from the next`);
          else assert.ok(gap >= SPACE.gap - 1e-9, `${where}: the pile and the open record part by ${gap.toFixed(2)} mm`);
        }
      }
    }
  }
});

test("the held-up sleeve floats clear of the crate", () => {
  const low = sleeveCorners(PRESENTED).reduce((a, b) => (a.y < b.y ? a : b));
  assert.ok(low.y > CRATE.front + 50, `its lowest corner is ${(low.y - CRATE.front).toFixed(0)} mm over the front wall`);
});

test("the crate stands clear of deck B", () => {
  const deckRight = WARM4.width / 2 + 20 + MK7.width;
  const corners = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) => {
      const x = (sx * CRATE.width) / 2;
      const z = (sz * CRATE.depth) / 2;
      return CRATE_AT.x + x * Math.cos(CRATE_AT.yaw) + z * Math.sin(CRATE_AT.yaw);
    })
  );
  assert.ok(Math.min(...corners) > deckRight + 40, `gap ${(Math.min(...corners) - deckRight).toFixed(1)} mm`);
});
