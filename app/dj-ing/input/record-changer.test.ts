// Changing records: the order of things, the waiting, and the other deck left alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { VinylRecord } from "../engine/types.ts";
import { CHANGE, type ChangerArm, type ChangerDeck, type ChangerView, RecordChanger } from "./record-changer.ts";

const record = (id: string): VinylRecord => ({
  id,
  title: id,
  artist: "test",
  audioSrc: `/${id}.m4a`,
  peaksSrc: `/${id}.peaks.bin`,
  bpm: 126,
  firstDownbeatSec: 0,
  rpm: 33,
  labelColor: "#888888",
  credit: "test",
});

type Prepared = { record: VinylRecord; peaks: string };

class FakeDeck implements ChangerDeck<Prepared> {
  current: { record: VinylRecord; peaks?: unknown } | null = null;
  loading: VinylRecord | null = null;
  log: string[] = [];
  pending = new Map<string, { resolve: (p: Prepared) => void; reject: (e: Error) => void }>();
  prepare(r: VinylRecord): Promise<Prepared> {
    this.log.push(`prepare ${r.id}`);
    return new Promise((resolve, reject) => this.pending.set(r.id, { resolve, reject }));
  }
  ready(id: string) {
    this.pending.get(id)?.resolve({ record: record(id), peaks: `peaks of ${id}` });
  }
  fail(id: string) {
    this.pending.get(id)?.reject(new Error("decode failed"));
  }
  put(p: Prepared, theta: number) {
    this.log.push(`put ${p.record.id} at ${theta}`);
    this.current = { record: p.record, peaks: p.peaks };
  }
  unload() {
    this.log.push(`unload ${this.current?.record.id}`);
    this.current = null;
  }
}

class FakeArm implements ChangerArm {
  resting = true;
  returning = false;
  hand = false;
  calls = 0;
  returnArm() {
    this.calls++;
    this.returning = true;
  }
  arrive() {
    this.resting = true;
    this.returning = false;
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function rig() {
  const decks: [FakeDeck, FakeDeck] = [new FakeDeck(), new FakeDeck()];
  const arms: [FakeArm, FakeArm] = [new FakeArm(), new FakeArm()];
  const errors: string[] = [];
  const changer = new RecordChanger<Prepared>(decks, arms, (e) => errors.push(e.message));
  const views: [ChangerView, ChangerView] = [
    { needle: false, radius: null, running: true, loaded: false, thetaR: 0 },
    { needle: false, radius: null, running: true, loaded: false, thetaR: 0 },
  ];
  let now = 0;
  const run = (seconds: number, step = 1 / 60) => {
    for (let t = 0; t < seconds; t += step) {
      now += step;
      views[0]!.loaded = decks[0].current !== null;
      views[1]!.loaded = decks[1].current !== null;
      changer.tick(now, views);
    }
  };
  return { decks, arms, changer, run, errors, now: () => now };
}

test("a live deck: the arm goes home first, then the old record leaves, then the new one is laid down", async () => {
  const { decks, arms, changer, run } = rig();
  decks[1].current = { record: record("old"), peaks: "old peaks" };
  arms[1].resting = false; // the needle is in the groove
  assert.ok(changer.request(1, record("new"), "presented", { needle: true, radius: 120, running: true }));
  assert.equal(arms[1].calls, 1, "the arm is sent home at once: the music stops there");
  run(0.5);
  assert.deepEqual(decks[1].log, ["prepare new"], "nothing comes off while the arm is over the record");
  arms[1].arrive();
  run(0.05);
  assert.deepEqual(decks[1].log, ["prepare new", "unload old"]);
  assert.ok(changer.hidesRecord(1));
  const going = changer.discs().find((d) => d.record.id === "old");
  assert.deepEqual(going?.to, { at: "slot", id: "old" }, "the old record heads for its own sleeve");
  decks[1].ready("new");
  await flush();
  run(CHANGE.inDelay + CHANGE.in + CHANGE.land + 0.1);
  assert.deepEqual(decks[1].log, ["prepare new", "unload old", "put new at 0"]);
  run(0.05);
  assert.equal(changer.busy(1), false, "done once the new record is heard on the platter");
  assert.equal(changer.hidesRecord(1), false);
  assert.equal(arms[1].calls, 1, "and the needle is left to the DJ");
});

test("the other deck hears nothing of it", async () => {
  const { decks, changer, run } = rig();
  decks[0].current = { record: record("playing") };
  decks[1].current = { record: record("old") };
  changer.request(1, record("new"), "slot", null);
  decks[1].ready("new");
  await flush();
  run(4);
  assert.deepEqual(decks[0].log, []);
  assert.equal(decks[0].current?.record.id, "playing");
});

test("a slow decode: the new record waits over the platter until its sound is ready", async () => {
  const { decks, changer, run } = rig();
  changer.request(0, record("slow"), "slot", null);
  run(3);
  assert.deepEqual(decks[0].log, ["prepare slow"], "still in the hand");
  assert.deepEqual(changer.discs()[0].to, { at: "hover", deck: 0, yaw: 0 });
  decks[0].ready("slow");
  await flush();
  run(CHANGE.land + 0.1);
  assert.deepEqual(decks[0].log, ["prepare slow", "put slow at 0"]);
});

test("a bare deck takes the new record straight away", async () => {
  const { decks, changer, run } = rig();
  changer.request(0, record("first"), "slot", null);
  decks[0].ready("first");
  await flush();
  run(CHANGE.in + CHANGE.land + 0.1);
  assert.deepEqual(decks[0].log, ["prepare first", "put first at 0"]);
});

test("one change at a time per deck, and only records that are in their sleeves", async () => {
  const { decks, changer, run, now } = rig();
  decks[0].current = { record: record("a") };
  decks[1].current = { record: record("b") };
  assert.equal(changer.request(0, record("b"), "slot", null), false, "b is on the other deck");
  assert.ok(changer.request(1, record("c"), "slot", null));
  assert.equal(changer.request(1, record("d"), "slot", null), false, "deck B is busy");
  assert.equal(changer.isHome("c"), false, "c is out of its sleeve");
  run(0.05);
  const left = now();
  assert.equal(changer.isHome("b"), false, "b is on its way home");
  assert.equal(changer.request(0, record("b"), "slot", null), false, "and can't be taken mid-air");
  run(CHANGE.out);
  assert.ok(now() >= left + CHANGE.out - 0.02);
  assert.equal(changer.isHome("b"), true, "back in its sleeve");
  assert.ok(changer.request(0, record("b"), "slot", null), "deck A can have it now");
  void decks;
});

test("a record whose sound fails goes back to its sleeve and the platter stays bare", async () => {
  const { decks, changer, run, errors } = rig();
  decks[0].current = { record: record("old") };
  changer.request(0, record("broken"), "slot", null);
  decks[0].fail("broken");
  await flush();
  run(3);
  assert.deepEqual(errors, ["decode failed"]);
  assert.equal(changer.busy(0), false);
  assert.equal(decks[0].current, null);
  run(CHANGE.out + 0.1);
  assert.ok(changer.isHome("broken") && changer.isHome("old"));
});
