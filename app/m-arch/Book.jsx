"use client";

import { memo, useEffect, useRef, useState } from "react";
import { pageTurn } from "./book/page-turn";

/** A page is half the book: up to 620px wide, half the width on phones, sized by height on a phone held sideways. */
const SIZES = "(orientation: landscape) and (max-height: 540px) 62vh, (max-width: 700px) 48vw, 620px";
/** Leaves either side of the open spread kept in the DOM; must match pageTurn's `span`. */
const SPAN = 3;

function Face({ face, side, inset, board, priority }) {
  return (
    <div
      className="arch-face"
      data-front={side === "front" ? "" : undefined}
      data-back={side === "back" ? "" : undefined}
      data-inset={inset ? "" : undefined}
      style={{ "--face": face.color, "--board": board }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-optimized AVIF with its own srcset */}
      <img
        src={face.src}
        srcSet={face.srcSet}
        sizes={SIZES}
        alt={face.alt}
        width={1240}
        height={1535}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        draggable={false}
      />
    </div>
  );
}

/** The leaves never re-render: the page-turn controller owns their transforms and stacking. */
const Pages = memo(function Pages({ album, priority }) {
  const count = album.leaves.length;
  return (
    <div className="arch-book__pages" data-book-pages>
      {album.leaves.map((leaf, i) => {
        const board = i === 0 || i === count - 1;
        return (
          <div
            key={leaf.front.n}
            className="arch-leaf"
            data-leaf
            data-board={board ? "" : undefined}
            data-far={!board && i >= SPAN ? "" : undefined}
            style={{ zIndex: 10 + count - i }}
          >
            <Face face={leaf.front} side="front" inset={i === count - 1} board={album.board} priority={priority && i === 0} />
            <Face face={leaf.back} side="back" inset={i === 0} board={album.board} />
          </div>
        );
      })}
    </div>
  );
});

/**
 * One album as a book, centered in a stage that fills its slide. The page-turn controller is handed to
 * `onReady` (and null on teardown); `onTurn` reports the open spread; `onEdge` reports a turn asked for
 * past either cover.
 */
export default function Book({ album, priority = false, onTurn, onReady, onEdge }) {
  const stageRef = useRef(null);
  const bookRef = useRef(null);
  const spreadRef = useRef(0);
  const callbacks = useRef({ onTurn, onReady, onEdge });
  callbacks.current = { onTurn, onReady, onEdge };
  const [motion, setMotion] = useState(0);

  // A change of the reduced-motion preference tears the book down and builds it again, on the same spread.
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setMotion((n) => n + 1);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const book = bookRef.current;
    const turn = pageTurn(book, {
      initial: spreadRef.current,
      span: SPAN,
      onTurn: (n) => {
        spreadRef.current = n;
        callbacks.current.onTurn?.(n);
      },
      onEdge: (forward) => callbacks.current.onEdge?.(forward),
    });
    callbacks.current.onReady?.(turn);
    // The DOM book works on its own; three.js loads after it and takes over the drawing once ready.
    let view;
    let unmounted = false;
    import("./book/webgl-book")
      .then(({ webglBook }) => {
        if (unmounted) return;
        view = webglBook(turn, {
          stage: stageRef.current,
          book,
          pages: book.querySelector("[data-book-pages]"),
          board: album.board,
          colors: album.leaves.map((leaf) => [leaf.front.color, leaf.back.color]),
        });
      })
      .catch((error) => console.error(error));
    return () => {
      unmounted = true;
      view?.revert();
      turn.revert();
      callbacks.current.onReady?.(null);
    };
  }, [album, motion]);

  return (
    <div className="arch-stage" ref={stageRef}>
      <div
        ref={bookRef}
        className="arch-book"
        tabIndex={0}
        role="group"
        aria-roledescription="book"
        aria-label={`${album.title}. Drag or tap a page, or use the left and right arrow keys, to turn it.`}
        style={{ translate: "-25% 0" }}
      >
        <Pages album={album} priority={priority} />
      </div>
    </div>
  );
}
