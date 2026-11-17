// Checkouts ("outs"): the way to finish a score on a double with the darts left.
//
// Three darts in hand: the professional chart, the majority route across four
// published charts (DartCounter, Ken Berman's "How the Pros Do It", darts501,
// dartbase). With fewer darts the route can change, the way players change it:
//   2 darts  the chart's route when it already takes two; 61-70 aims at the treble
//            whose single leaves the bull; 101, 104, 107 and 110 go T17-T20 + Bull
//   1 dart   the double, or the bull for 50
// Anything else is found by searching every route and ranking them the way players
// choose: fewest darts, then the friendliest finishing double, then setup darts
// that are easy to hit.

const CHART = new Map(
  (
  "170 T20 T20 Bull,167 T20 T19 Bull,164 T20 T18 Bull,161 T20 T17 Bull,160 T20 T20 D20," +
  "158 T20 T20 D19,157 T20 T19 D20,156 T20 T20 D18,155 T20 T19 D19,154 T20 T18 D20,153 T20 T19 D18," +
  "152 T20 T20 D16,151 T20 T17 D20,150 T20 T18 D18,149 T20 T19 D16,148 T20 T16 D20,147 T20 T17 D18," +
  "146 T20 T18 D16,145 T20 T15 D20,144 T20 T20 D12,143 T20 T17 D16,142 T20 T14 D20,141 T20 T19 D12," +
  "140 T20 T20 D10,139 T19 T14 D20,138 T20 T18 D12,137 T20 T19 D10,136 T20 T20 D8,135 T20 T17 D12," +
  "134 T20 T14 D16,133 T20 T19 D8,132 T20 T16 D12,131 T20 T13 D16,130 T20 T20 D5,129 T19 T20 D6," +
  "128 T18 T14 D16,127 T20 T17 D8,126 T19 T19 D6,125 25 T20 D20,124 T20 T14 D11,123 T19 T16 D9," +
  "122 T18 T18 D7,121 T20 T11 D14,120 T20 20 D20,119 T19 T12 D13,118 T20 18 D20,117 T20 17 D20," +
  "116 T20 16 D20,115 T19 18 D20,114 T20 14 D20,113 T20 13 D20,112 T20 20 D16,111 T19 14 D20," +
  "110 T20 18 D16,109 T20 17 D16,108 T19 19 D16,107 T20 15 D16,106 T20 14 D16,105 T20 13 D16," +
  "104 T20 12 D16,103 T20 11 D16,102 T20 10 D16,101 T20 9 D16,100 T20 D20,99 T19 10 D16,98 T20 D19," +
  "97 T19 D20,96 T20 D18,95 T19 D19,94 T18 D20,93 T19 D18,92 T20 D16,91 T17 D20,90 T20 D15," +
  "89 T19 D16,88 T20 D14,87 T17 D18,86 T18 D16,85 T15 D20,84 T20 D12,83 T17 D16,82 Bull D16," +
  "81 T19 D12,80 T20 D10,79 T19 D11,78 T18 D12,77 T19 D10,76 T20 D8,75 T17 D12,74 T14 D16,73 T19 D8," +
  "72 T16 D12,71 T13 D16,70 T18 D8,69 T15 D12,68 T20 D4,67 T17 D8,66 T10 D18,65 25 D20,64 T16 D8," +
  "63 T13 D12,62 T10 D16,61 25 D18,60 20 D20,59 19 D20,58 18 D20,57 17 D20,56 16 D20,55 15 D20," +
  "54 14 D20,53 13 D20,52 20 D16,51 19 D16,50 18 D16,49 17 D16,48 16 D16,47 15 D16,46 14 D16," +
  "45 13 D16,44 12 D16,43 11 D16,42 10 D16,41 9 D16,40 D20,39 7 D16,38 D19,37 5 D16,36 D18,35 3 D16," +
  "34 D17,33 1 D16,32 D16,31 15 D8,30 D15,29 13 D8,28 D14,27 11 D8,26 D13,25 9 D8,24 D12,23 7 D8," +
  "22 D11,21 5 D8,20 D10,19 3 D8,18 D9,17 1 D8,16 D8,15 7 D4,14 D7,13 5 D4,12 D6,11 3 D4,10 D5," +
  "9 1 D4,8 D4,7 3 D2,6 D3,5 1 D2,4 D2,3 1 D1,2 D1,"
  )
    .split(",")
    .filter(Boolean)
    .map((line) => {
      const [score, ...route] = line.split(" ");
      return [Number(score), route];
    })
);

// with two darts left: at 61-70 the treble whose single still leaves the bull,
// and the four tons-and-a-bit the bull finishes
const TWO_DART_BULL_SETUP = { 70: ["T20", "D5"], 69: ["T19", "D6"], 68: ["T18", "D7"], 67: ["T17", "D8"], 66: ["T16", "D9"], 65: ["T15", "D10"], 64: ["T14", "D11"], 63: ["T13", "D12"], 62: ["T12", "D13"], 61: ["T11", "D14"], 110: ["T20", "Bull"], 107: ["T19", "Bull"], 104: ["T18", "Bull"], 101: ["T17", "Bull"] };

const SEGMENTS = [];
for (let n = 1; n <= 20; n++) {
  SEGMENTS.push({ label: `${n}`, value: n, kind: "single", n });
  SEGMENTS.push({ label: `D${n}`, value: n * 2, kind: "double", n });
  SEGMENTS.push({ label: `T${n}`, value: n * 3, kind: "treble", n });
}
SEGMENTS.push({ label: "25", value: 25, kind: "bull" });
SEGMENTS.push({ label: "Bull", value: 50, kind: "bullseye" });

const FINISHES = SEGMENTS.filter((s) => s.kind === "double" || s.kind === "bullseye");

// How much players dislike finishing on a double. D20, D16 and D8 lead: D16 and
// D8 keep halving into doubles after a single 8 or 4 goes in instead. The bull is
// a last resort, D1 ("the madhouse") worse.
const FINISH_COST = {
  20: 0, 16: 0.2, 8: 0.5, 10: 0.7, 12: 0.7, 18: 0.9, 4: 1, 14: 1.2, 6: 1.3, 2: 1.6,
  13: 1.8, 11: 1.8, 15: 1.9, 9: 2, 7: 2, 17: 2, 5: 2.1, 19: 2.1, 3: 2.2, 1: 3,
};
const finishCost = (s) => (s.kind === "bullseye" ? 2.4 : FINISH_COST[s.n]);

// Setup darts: big singles are the easiest, then the trebles players practise
// (20, 19, 18, 17), then the rest. A double used as a setup is a wasted chance.
function setupCost(s) {
  if (s.kind === "single") return 0.2 + (20 - s.n) * 0.02;
  if (s.kind === "treble") return 0.6 + (s.n >= 17 ? (20 - s.n) * 0.15 : 0.8 + (20 - s.n) * 0.05);
  if (s.kind === "bull") return 1.4;
  if (s.kind === "bullseye") return 1.8;
  return 2.5; // a double
}

function search(score, darts) {
  let best = null;
  const consider = (route, cost) => {
    if (!best || route.length < best.route.length || (route.length === best.route.length && cost < best.cost))
      best = { route, cost };
  };
  for (const finish of FINISHES) {
    const rest = score - finish.value;
    if (rest === 0) consider([finish], finishCost(finish));
    if (darts < 2 || rest <= 0) continue;
    for (const a of SEGMENTS) {
      if (a.value === rest) consider([a, finish], setupCost(a) + finishCost(finish));
      if (darts < 3 || a.value >= rest) continue;
      for (const b of SEGMENTS) {
        // a before b: the bigger dart first, the way it's thrown
        if (a.value + b.value === rest && a.value >= b.value)
          consider([a, b, finish], setupCost(a) + setupCost(b) * 0.9 + finishCost(finish));
      }
    }
  }
  return best && best.route.map((s) => s.label);
}

let tables = null;
function build() {
  tables = [null, new Map(), new Map(), new Map()];
  for (let darts = 1; darts <= 3; darts++)
    for (let score = 2; score <= 170; score++) {
      const route = search(score, darts);
      if (route) tables[darts].set(score, route);
    }
}

// The out for `score` with `darts` darts left, e.g. ["T20", "T20", "Bull"], or
// null when there isn't one.
export function checkout(score, darts = 3) {
  if (score > 170 || score < 2 || darts < 1) return null;
  const chart = CHART.get(score);
  if (darts >= 3 && chart) return chart;
  if (darts === 2) {
    if (TWO_DART_BULL_SETUP[score]) return TWO_DART_BULL_SETUP[score];
    if (chart && chart.length <= 2) return chart;
  }
  if (darts === 1 && chart && chart.length === 1) return chart;
  if (!tables) build();
  return tables[Math.min(darts, 3)].get(score) ?? null;
}
