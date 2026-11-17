"use client";

import { Suspense, lazy, useEffect, useState } from "react";

import { BOARD_POSITION, BOARD_ROTATION } from "./board";

// The game's code stays out of the home page's first load: it starts loading when
// the pointer reaches the board and is needed once someone steps up to it.
const loadGame = () => import("./DartsGame");
const DartsGame = lazy(loadGame);

// The dartboard's frame (centred on the bull, see board.js), the click target that
// starts a game, and once played, the game.
export default function DartsBoard({ active, boardRef, targetProps, hitRadius }) {
  const [played, setPlayed] = useState(false);
  useEffect(() => {
    if (active) setPlayed(true);
  }, [active]);

  return (
    <group ref={boardRef} position={BOARD_POSITION} rotation={BOARD_ROTATION}>
      {/* a little larger than the board, so it's easy to hit from across the room */}
      {!active && (
        <mesh
          position-z={0.004}
          {...targetProps}
          onPointerOver={(e) => {
            loadGame();
            targetProps.onPointerOver?.(e);
          }}
        >
          <circleGeometry args={[hitRadius, 40]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
      )}

      {played && (
        <Suspense fallback={null}>
          <DartsGame active={active} boardRef={boardRef} />
        </Suspense>
      )}
    </group>
  );
}
