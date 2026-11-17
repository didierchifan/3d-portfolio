// Where things go at the oche, in canvas pixels: the board's spot on screen
// (which the camera frames, see camera.js) and the score cards around it. One
// function, so the camera and the HUD can't disagree.
//
// Desktop: a card per player either side of the board, their tops just below the
// board's, so a card only grows downwards as turns are added. Phones: the board on
// top, both cards below it, over the nav bar's strip.

export const CONTROLS_H = 44; // the control rail along the top
const PHONE_TOP = 88; // the phone's top nav strip, which the rail takes over
const PHONE_SCORE = 150; // the least the cards need below the board

export function dartsLayout({ width, height, axis, phone }) {
  const top = phone ? PHONE_TOP : 16 + CONTROLS_H + 12;
  const bottom = axis + (phone ? 0 : 28);
  const freeH = height - top - bottom;

  if (phone) {
    const size = Math.min(width - 28, freeH - PHONE_SCORE - 20);
    const boardTop = top + 8;
    const board = { x: width / 2, y: boardTop + size / 2, size };
    const panelTop = boardTop + size + 12;
    return {
      phone,
      top,
      board,
      panels: [{ id: "score", x: 12, y: panelTop, w: width - 24, h: Math.max(PHONE_SCORE, height - bottom - panelTop - 8) }],
    };
  }

  const card = Math.round(Math.min(320, Math.max(240, width * 0.2)));
  const gap = 28;
  const size = Math.min(freeH - 16, width - 2 * (card + gap) - 48);
  const board = { x: width / 2, y: top + freeH / 2, size };
  // a little below the board's top edge, which keeps the right card clear of the
  // CV button in the corner
  const y = board.y - size / 2 + size * 0.06;
  const h = top + freeH - y;
  return {
    phone,
    top,
    board,
    panels: [
      { id: "left", x: board.x - size / 2 - gap - card, y, w: card, h },
      { id: "right", x: board.x + size / 2 + gap, y, w: card, h },
    ],
  };
}
