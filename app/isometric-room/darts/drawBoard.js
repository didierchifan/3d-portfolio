// The vector dartboard: a regulation board drawn with the Canvas 2D API, as a
// pure function of the look config (see look.js). The same drawing becomes the
// board's texture in the room and the preview in the lab.

import { MM, SECTORS } from "./board";

const DEG = Math.PI / 180;

// canvas angles run clockwise from +x; sector i is centred i * 18° clockwise of the top
const sectorAngle = (i) => (-90 + i * 18) * DEG;

function ring(ctx, inner, outer, start, end) {
  ctx.beginPath();
  ctx.arc(0, 0, outer, start, end);
  if (inner > 0) ctx.arc(0, 0, inner, end, start, true);
  else ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();
}

// The font stack for the numbers. next/font gives its faces generated family
// names: Archivo's sits in a CSS variable, Inter's on the body.
export function numberFont(board) {
  if (typeof document === "undefined") return "sans-serif";
  const family =
    board.numbers.font === "archivo"
      ? getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim()
      : getComputedStyle(document.body).fontFamily;
  return family || "system-ui, sans-serif";
}

// Draws the board centred in a size × size canvas, filling it edge to edge.
export function drawBoard(ctx, size, board) {
  const { colors, wire, numbers } = board;
  const px = size / 2 / MM.board; // pixels per millimetre
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);
  ctx.scale(px, px); // from here on, units are millimetres

  // the black outer ring that carries the numbers
  ctx.fillStyle = colors.border;
  ring(ctx, 0, MM.board, 0, Math.PI * 2);

  // the twenty beds: singles alternate black and cream (20 is black), and the
  // doubles and trebles are red on the black beds, green on the cream ones
  for (let i = 0; i < 20; i++) {
    const start = sectorAngle(i) - 9 * DEG;
    const end = sectorAngle(i) + 9 * DEG;
    const dark = i % 2 === 0;
    ctx.fillStyle = dark ? colors.black : colors.cream;
    ring(ctx, MM.bull, MM.trebleIn, start, end);
    ring(ctx, MM.trebleOut, MM.doubleIn, start, end);
    ctx.fillStyle = dark ? colors.red : colors.green;
    ring(ctx, MM.trebleIn, MM.trebleOut, start, end);
    ring(ctx, MM.doubleIn, MM.doubleOut, start, end);
  }
  ctx.fillStyle = colors.green;
  ring(ctx, MM.bullseye, MM.bull, 0, Math.PI * 2);
  ctx.fillStyle = colors.red;
  ring(ctx, 0, MM.bullseye, 0, Math.PI * 2);

  // the spider: round wires on every ring edge, radial ones between the beds
  if (wire.width > 0) {
    ctx.strokeStyle = colors.wire;
    ctx.lineWidth = wire.width;
    for (const r of [MM.bullseye, MM.bull, MM.trebleIn, MM.trebleOut, MM.doubleIn, MM.doubleOut]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = sectorAngle(i) - 9 * DEG;
      ctx.moveTo(Math.cos(a) * MM.bull, Math.sin(a) * MM.bull);
      ctx.lineTo(Math.cos(a) * MM.doubleOut, Math.sin(a) * MM.doubleOut);
    }
    ctx.stroke();
  }

  // the numbers, centred in the outer ring
  ctx.fillStyle = colors.numbers;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${numbers.weight} ${numbers.size}px ${numberFont(board)}`;
  if ("fontStretch" in ctx) ctx.fontStretch = numbers.stretch;
  const radius = (MM.doubleOut + MM.board) / 2 + numbers.offset;
  for (let i = 0; i < 20; i++) {
    const a = sectorAngle(i);
    ctx.save();
    ctx.translate(Math.cos(a) * radius, Math.sin(a) * radius);
    // radial, as on Winmau and Unicorn boards: the top half leans out with the
    // circle, the bottom half is turned round so it still reads upright
    if (numbers.orientation === "radial") {
      const turn = i * 18 > 90 && i * 18 < 270 ? Math.PI : 0;
      ctx.rotate(a + Math.PI / 2 - turn);
    }
    // the cap height sits optically centred, a touch below the em box's middle
    ctx.fillText(String(SECTORS[i]), 0, numbers.size * 0.04);
    ctx.restore();
  }

  ctx.restore();
}
