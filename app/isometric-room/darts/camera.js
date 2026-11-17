import * as THREE from "three";
import { BOARD } from "./board";

// The throwing view looks straight at the board, so the vector board reads flat,
// like a drawing of a board. A hair of yaw keeps the azimuth inside the room
// camera's limits, which stop just short of looking straight along +x.
const YAW = 0.002;

// At the oche a drag aims a dart, so the camera ignores the pointer there: every
// mouse and touch gesture maps to NONE, and back again on leaving. Setting
// controls.enabled = false would also stop drei from updating the controls, and
// with it the flight to the board.
const heldInputs = new WeakMap();
export function holdCamera(controls, hold) {
  if (hold && !heldInputs.has(controls)) {
    heldInputs.set(controls, {
      mouseButtons: { ...controls.mouseButtons },
      touches: { ...controls.touches },
    });
    const { NONE } = controls.constructor.ACTION;
    for (const key of Object.keys(controls.mouseButtons)) controls.mouseButtons[key] = NONE;
    for (const key of Object.keys(controls.touches)) controls.touches[key] = NONE;
  } else if (!hold && heldInputs.has(controls)) {
    const { mouseButtons, touches } = heldInputs.get(controls);
    Object.assign(controls.mouseButtons, mouseButtons);
    Object.assign(controls.touches, touches);
    heldInputs.delete(controls);
  }
}

// --time-axis-h is a calc(), so it is measured rather than parsed
export function timeAxisHeight() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;height:var(--time-axis-h, 0px)";
  document.body.appendChild(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
}

// Flies the camera to face the board so it fills `rect` ({ x, y, size } in canvas
// pixels: the board's centre and diameter on screen), the spot the HUD's layout
// keeps for it (see layout.js).
export function frameDartboard(controls, board, rect) {
  const { camera } = controls;
  const width = camera.right - camera.left;
  const height = camera.top - camera.bottom;
  const zoom = rect.size / (BOARD.radius * 2);

  const toCamera = new THREE.Vector3(-Math.cos(YAW), 0, Math.sin(YAW));
  const right = new THREE.Vector3(Math.sin(YAW), 0, Math.cos(YAW));
  const target = board.getWorldPosition(new THREE.Vector3());
  // move the view so the board lands on rect's centre rather than the canvas's
  target.addScaledVector(right, -(rect.x - width / 2) / zoom);
  target.y += (rect.y - height / 2) / zoom;
  const eye = target.clone().addScaledVector(toCamera, 8);
  controls.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, true);
  controls.zoomTo(zoom, true);
}
