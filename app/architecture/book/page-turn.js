import gsap from "gsap";

const PI = Math.PI;

/** How a paper leaf bends while it moves: its fore-edge trails a free turn and leads a drag. Boards stay flat. */
export const FLEX_TRAIL = -0.55;
export const FLEX_LEAD = 0.32;

/** Swap for the project's helper if it gets one. */
export function prefersReducedMotion() {
  if (typeof window === "undefined") return true;
  const choice = document.documentElement.dataset.motion;
  if (choice === "reduced") return true;
  if (choice === "full") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A book you leaf through. Each `[data-leaf]` inside `[data-book-pages]` holds a `[data-front]` and a
 * `[data-back]` face: its front shows on the right before it turns, its back on the left after. The first
 * leaf is the front cover board and the last the back cover board; the leaves between are paper.
 *
 * The book opens closed on its cover, centered. Drag a page across the spine, tap it, or press the arrow
 * keys, and the leaf turns over. Released short of the spine, or flicked back, it falls back.
 *
 * This controller owns the turn state. It draws the DOM book itself, and anything else drawing the book
 * (the WebGL layer) reads `angles` and `flex` and subscribes to changes.
 */
export function pageTurn(book, { duration = 0.9, initial = 0, span = 3, onTurn, onEdge } = {}) {
  const pagesLayer = book.querySelector("[data-book-pages]");
  const leaves = Array.from(pagesLayer.querySelectorAll(":scope > [data-leaf]"));
  const count = leaves.length;
  const faces = leaves.map((leaf) => [leaf.querySelector("[data-front]"), leaf.querySelector("[data-back]")]);
  const saved = [book, ...leaves].map((el) => [el, el.getAttribute("style")]);
  const savedFar = leaves.map((leaf) => leaf.hasAttribute("data-far"));
  const reduced = prefersReducedMotion();
  const isBoard = (i) => i === 0 || i === count - 1;

  /** Radians: 0 lying on the right, π turned onto the left. */
  const angles = new Float32Array(count);
  /** Signed bend at full lift; the drawn bend is `flex * sin(angle)`, so a resting leaf is flat. */
  const flex = new Float32Array(count);
  const tweens = new Array(count);
  let turned = gsap.utils.clamp(0, count, Math.round(initial));
  for (let i = 0; i < turned; i++) angles[i] = PI;

  // A shade on each DOM face, darkest as the leaf stands on edge. The WebGL layer lights its own.
  const shades = faces.flat().map((face, k) => {
    const shade = document.createElement("i");
    shade.setAttribute("aria-hidden", "true");
    shade.className = "arch-face__shade";
    shade.style.background = `linear-gradient(${k % 2 ? "270deg" : "90deg"}, rgb(0 0 0 / 0.35), rgb(0 0 0 / 0) 70%)`;
    face.append(shade);
    return shade;
  });

  const listeners = new Set();
  const api = {
    count,
    angles,
    flex,
    faces,
    isBoard,
    /** Bumped on every change, so a renderer can skip identical frames. */
    version: 0,
    /** Perspective distance in CSS pixels, from the book's width. */
    perspective: 2000,
    get turned() {
      return turned;
    },
    moving: (i) => angles[i] > 1e-4 && angles[i] < PI - 1e-4,
    /** The leaves worth drawing: the boards, a few either side of the open spread, and any in the air. */
    near(i, extra = 0) {
      if (isBoard(i)) return true;
      if (i >= turned - span - extra && i < turned + span + extra) return true;
      return api.moving(i);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    next: () => turnTo(true),
    previous: () => turnTo(false),
    revert,
  };

  const notify = () => {
    api.version++;
    listeners.forEach((fn) => fn());
  };

  /** Stacking, which leaves exist in the DOM, and the shift that centers a closed book on its cover. */
  const layout = () => {
    leaves.forEach((leaf, i) => {
      const a = angles[i];
      // At rest: the next leaf to turn on top of the right stack, the last turned on top of the left.
      // In the air: above both stacks, ordered by the side each is over.
      const z = api.moving(i) ? 1000 + (a < PI / 2 ? count - i : i) : i < turned ? 10 + i : 10 + count - i;
      leaf.style.zIndex = String(z);
      leaf.toggleAttribute("data-far", !api.near(i));
    });
    const closedFront = (1 + Math.cos(angles[0])) / 2;
    const closedBack = (1 - Math.cos(angles[count - 1])) / 2;
    api.shift = -0.25 * closedFront + 0.25 * closedBack;
    book.style.translate = `${(api.shift * 100).toFixed(3)}% 0`;
    // How closed each side is, for styles that frame only the visible part, such as the focus ring.
    book.style.setProperty("--closed-front", closedFront.toFixed(3));
    book.style.setProperty("--closed-back", closedBack.toFixed(3));
  };

  const draw = (i) => {
    gsap.set(leaves[i], { rotationY: (-angles[i] * 180) / PI, transformPerspective: api.perspective, force3D: true });
    const lift = Math.sin(angles[i]);
    shades[i * 2].style.opacity = shades[i * 2 + 1].style.opacity = String(lift * 0.9);
  };

  const apply = (i) => {
    draw(i);
    layout();
    notify();
  };

  /** Animates leaf `i` to rest at `to`, bending on the way unless it is a board. */
  const settle = (i, to, seconds, ease = "power2.inOut") => {
    tweens[i]?.kill();
    const proxy = { a: angles[i], f: flex[i] };
    const board = isBoard(i);
    const tl = gsap.timeline({
      onUpdate: () => {
        angles[i] = proxy.a;
        flex[i] = board ? 0 : proxy.f;
        apply(i);
      },
      onComplete: () => {
        tweens[i] = undefined;
        angles[i] = to;
        flex[i] = 0;
        apply(i);
      },
    });
    const time = reduced ? 0 : Math.max(0.05, seconds);
    tl.to(proxy, { a: to, duration: time, ease }, 0);
    // A leaf at rest takes its free-turn bend at once; one let go from a drag eases into it.
    if (!api.moving(i)) proxy.f = FLEX_TRAIL;
    tl.to(proxy, { f: FLEX_TRAIL, duration: Math.min(time, 0.35), ease: "power1.out" }, 0);
    tweens[i] = tl;
    return tl;
  };

  const boardTime = (i) => (isBoard(i) ? 1.15 : 1);

  const turnTo = (forward) => {
    const i = forward ? turned : turned - 1;
    if (i < 0 || i >= count) {
      // Past either cover: the caller may move on, such as to the next album.
      onEdge?.(forward);
      return null;
    }
    setPeek(-1, true);
    turned += forward ? 1 : -1;
    onTurn?.(turned);
    const remaining = forward ? 1 - angles[i] / PI : angles[i] / PI;
    return settle(i, forward ? PI : 0, duration * boardTime(i) * Math.max(0.35, remaining));
  };

  // A mouse resting near a fore-edge lifts that leaf a little, to show it can be taken.
  let peeked = -1;
  let peekTween = null;
  const PEEK = 0.16;
  function setPeek(i, quiet = false) {
    if (i === peeked) return;
    const last = peeked;
    peeked = i;
    // Lower the last peeked leaf, unless a turn has taken it over since.
    const ownPeek = tweens[last] === peekTween || !tweens[last]?.isActive();
    if (last >= 0 && ownPeek && api.moving(last) && !held) {
      settle(last, last < turned ? PI : 0, 0.45, "power2.out");
    }
    if (i < 0 || quiet || reduced) return;
    tweens[i]?.kill();
    const rest = i < turned ? PI : 0;
    const proxy = { a: angles[i], f: flex[i] };
    peekTween = tweens[i] = gsap.to(proxy, {
      a: rest + (i < turned ? -PEEK : PEEK) * (isBoard(i) ? 0.6 : 1),
      f: isBoard(i) ? 0 : FLEX_LEAD,
      duration: 0.5,
      ease: "power2.out",
      onUpdate: () => {
        angles[i] = proxy.a;
        flex[i] = proxy.f;
        apply(i);
      },
    });
  }

  const resize = () => {
    api.perspective = Math.round(book.offsetWidth * 2.6) || 2000;
    leaves.forEach((_, i) => draw(i));
    notify();
  };

  // Initial state.
  leaves.forEach((_, i) => draw(i));
  layout();
  resize();
  const resizer = new ResizeObserver(resize);
  resizer.observe(book);

  const aborter = new AbortController();
  const on = { signal: aborter.signal };
  /** The leaf under a pressed pointer, from pointerdown to release. */
  let held;

  const sideOf = (event) => {
    const box = book.getBoundingClientRect();
    const spine = box.left + box.width / 2;
    return { box, spine, width: box.width / 2, rel: (event.clientX - spine) / (box.width / 2) };
  };

  book.addEventListener(
    "pointerdown",
    (event) => {
      if (held || (event.pointerType === "mouse" && event.button !== 0)) return;
      const { spine, width, rel } = sideOf(event);
      // The right half takes the next leaf, the left half the last turned one.
      const forward = rel >= 0;
      const i = forward ? turned : turned - 1;
      if (i < 0 || i >= count) return;
      if (peeked !== i) setPeek(-1);
      tweens[i]?.kill();
      tweens[i] = undefined;
      peeked = -1;
      held = {
        i,
        id: event.pointerId,
        spine,
        width,
        x0: event.clientX,
        y0: event.clientY,
        t0: performance.now(),
        edge0: Math.cos(angles[i]) * width,
        forward,
        dragging: false,
        proxy: { a: angles[i] },
        vx: 0,
        lastX: event.clientX,
        lastT: performance.now(),
      };
      book.setPointerCapture(event.pointerId);
    },
    on,
  );

  book.addEventListener(
    "pointermove",
    (event) => {
      if (!held) {
        if (event.pointerType !== "mouse" || event.buttons) return;
        const { rel } = sideOf(event);
        setPeek(rel > 0.8 && rel <= 1 && turned < count ? turned : rel < -0.8 && rel >= -1 && turned > 0 ? turned - 1 : -1);
        return;
      }
      if (event.pointerId !== held.id) return;
      const dx = event.clientX - held.x0;
      if (!held.dragging) {
        if (Math.abs(dx) < 6) return;
        held.dragging = true;
        book.dataset.dragging = "";
        if (!isBoard(held.i)) {
          const i = held.i;
          const bend = { f: flex[i] };
          held.bend = gsap.to(bend, { f: FLEX_LEAD, duration: 0.3, ease: "power2.out", onUpdate: () => ((flex[i] = bend.f), notify()) });
        }
      }
      const now = performance.now();
      const dt = Math.max(1, now - held.lastT);
      held.vx = held.vx * 0.6 + ((event.clientX - held.lastX) / dt) * 0.4;
      held.lastX = event.clientX;
      held.lastT = now;
      // The fore-edge travels from where it was taken to the far edge as the pointer crosses from where it
      // pressed to the book's far side, so a page never jumps under the finger.
      const x = event.clientX - held.spine;
      const w = held.width;
      const edge = held.forward
        ? gsap.utils.mapRange(-w, held.x0 - held.spine, -w, held.edge0, x)
        : gsap.utils.mapRange(held.x0 - held.spine, w, held.edge0, w, x);
      const target = Math.acos(gsap.utils.clamp(-1, 1, edge / w));
      const i = held.i;
      if (reduced) {
        angles[i] = target;
        apply(i);
        return;
      }
      gsap.to(held.proxy, {
        a: target,
        duration: 0.18,
        ease: "power3.out",
        overwrite: true,
        onUpdate: () => {
          if (!held || held.i !== i) return;
          angles[i] = held.proxy.a;
          apply(i);
        },
      });
    },
    on,
  );

  const release = (event, cancelled = false) => {
    if (!held || event.pointerId !== held.id) return;
    const { i, dragging, forward, t0, vx } = held;
    gsap.killTweensOf(held.proxy);
    held.bend?.kill();
    held = undefined;
    delete book.dataset.dragging;
    if (book.hasPointerCapture(event.pointerId)) book.releasePointerCapture(event.pointerId);
    const wasTurned = i < turned;
    let over;
    if (!dragging) {
      // A tap turns the page it lands on; a long press without moving leaves it.
      over = !cancelled && performance.now() - t0 < 450 ? forward : wasTurned;
    } else if (Math.abs(vx) > 0.45) {
      // A flick decides by its direction.
      over = vx < 0;
    } else {
      over = angles[i] > PI / 2;
    }
    if (over && !wasTurned) {
      turned += 1;
      onTurn?.(turned);
    } else if (!over && wasTurned) {
      turned -= 1;
      onTurn?.(turned);
    }
    const remaining = over ? 1 - angles[i] / PI : angles[i] / PI;
    settle(i, over ? PI : 0, (dragging ? 0.55 : duration) * boardTime(i) * Math.max(0.3, remaining), dragging ? "power2.out" : "power2.inOut");
  };
  book.addEventListener("pointerup", (event) => release(event), on);
  book.addEventListener("pointercancel", (event) => release(event, true), on);
  book.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && !held && setPeek(-1), on);
  book.addEventListener("dragstart", (event) => event.preventDefault(), on);
  book.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      turnTo(event.key === "ArrowRight");
    },
    on,
  );

  let reverted = false;
  function revert() {
    if (reverted) return;
    reverted = true;
    aborter.abort();
    resizer.disconnect();
    tweens.forEach((tween) => tween?.kill());
    if (held) {
      gsap.killTweensOf(held.proxy);
      held.bend?.kill();
    }
    listeners.clear();
    shades.forEach((shade) => shade.remove());
    leaves.forEach((leaf, i) => leaf.toggleAttribute("data-far", savedFar[i]));
    saved.forEach(([el, style]) => (style === null ? el.removeAttribute("style") : el.setAttribute("style", style)));
    delete book.dataset.dragging;
  }

  return api;
}
