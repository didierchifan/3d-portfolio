import { useRef, useMemo, useState, useEffect } from "react";
import * as THREE from "three";

import { useFrame, useThree } from "@react-three/fiber";

import {
  Html,
  useGLTF,
  useTexture,
  useCursor,
  shaderMaterial,
} from "@react-three/drei";
import { ROOM_OBJECTS } from "./tooltipData";
import ShadersVideo from "./components/VideoTv";
import useMediaQuery from "./components/useQuery";
import { useControls } from "leva";
import DartsBoard from "./darts/DartsBoard";
import { frameDartboard, holdCamera, timeAxisHeight } from "./darts/camera";
import { BOARD } from "./darts/board";
import { dartsLayout } from "./darts/layout";
import { inPreview } from "../components/time-travel/ready";

const BATALEON_TEXTURE = "/isometric-room/3d-model/bataleon.webp";

// custom hook for texture loading
function useLoadedTexture(textureUrl) {
  const loadedTexture = useTexture(textureUrl);
  if (loadedTexture) {
    loadedTexture.colorSpace = THREE.SRGBColorSpace; // Set the correct encoding
    loadedTexture.flipY = "false";
  }
  return loadedTexture;
}

export default function Model({ cameraControlsRef, ...props }) {
  // const { rotationX, rotationY, rotationZ } = useControls({
  //   rotationX: { value: Math.PI, min: 0, max: 2 * Math.PI, step: 0.001 },
  //   rotationY: { value: Math.PI, min: 0, max: 2 * Math.PI, step: 0.001 },
  //   rotationZ: { value: Math.PI, min: 0, max: 2 * Math.PI, step: 0.001 },
  // });
  //loading the model
  const { nodes, materials } = useGLTF(
    "/isometric-room/3d-model/room-components.glb"
  );

  //load the baked texture
  const loadedTexture = useLoadedTexture("/isometric-room/3d-model/baked.webp");
  const bakedTexture = new THREE.MeshStandardMaterial({ map: loadedTexture });

  // the sofa corner (sofa, side table with cup and remote, plant) is behind you when
  // you sit on the sofa, so it dissolves away rather than the camera clipping through
  // it. alphaHash dissolves by dithering, which needs no transparency sorting.
  const sofaCornerMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({ map: loadedTexture, alphaHash: true }),
    [loadedTexture]
  );

  // the snowboard's uv island overlapped the side wall's in the bake, which painted a
  // flat copy of the board onto that wall. baked.webp has the wall painted clean, so
  // the board reads its graphic from bataleon.webp, a crop of the old atlas whose
  // top-left corner sat at (1768, 3872). repeat/offset map the atlas uvs onto the crop.
  const bataleonTexture = useTexture(BATALEON_TEXTURE);
  const bataleonMaterial = useMemo(() => {
    const atlasSize = 4096;
    const { width, height } = bataleonTexture.image;
    bataleonTexture.colorSpace = THREE.SRGBColorSpace;
    bataleonTexture.flipY = false;
    bataleonTexture.repeat.set(atlasSize / width, atlasSize / height);
    bataleonTexture.offset.set(-1768 / width, -3872 / height);
    return new THREE.MeshStandardMaterial({ map: bataleonTexture });
  }, [bataleonTexture]);

  //load the painting as separate texture
  const paintingTexture = useTexture("/isometric-room/3d-model/irlo.webp");

  //cv texture on ipad
  const cvImage = useTexture("/isometric-room/3d-model/ipad-resume.jpg");
  cvImage.colorSpace = THREE.SRGBColorSpace;
  cvImage.flipY = "true";

  // the monitor embeds didierchifan.com, which is this room. The "?embedded" query keeps
  // browsers from blocking a frame whose URL matches its parent, and the embedded copy
  // skips its own monitor iframe so the room nests once instead of forever.
  // Desktop only, so phones never download a second copy of the scene.
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [isEmbedded] = useState(
    () => typeof window !== "undefined" && window.self !== window.top
  );
  const showMonitorSite = isDesktop && !isEmbedded;
  // the homepage's Mac shows this room in its screen as a still picture: the laptop's live site would
  // only load (and count a visit) to be left out of it (components/mac/live.js)
  const [inMacScreen] = useState(() => typeof window !== "undefined" && inPreview());

  //active tooltip state
  const [activeToolTip, setActiveTooltip] = useState(null);

  // HAVE A SIT functionality

  //state: null = standing, "chair" = at the desk, "sofa" = watching the tv,
  //"darts" = at the oche, playing darts (see ./darts)
  const [seat, setSeat] = useState(null);
  const isStanding = seat === null;

  //hovered seat: null | "chair" | "sofa" | "darts". Seats are only clickable while standing
  const [hoveredSeat, setHoveredSeat] = useState(null);
  useCursor(isStanding && hoveredSeat !== null);
  const unhover = (name) => () =>
    setHoveredSeat((current) => (current === name ? null : current));
  // the tooltip keeps its words while it fades out
  const seatLabel = useRef("Click to sit");
  if (hoveredSeat) seatLabel.current = hoveredSeat === "darts" ? "Play darts" : "Click to sit";

  // the "Click to sit" tooltip follows the pointer while it's over a seat
  const rootRef = useRef();
  const seatTooltipRef = useRef();
  const trackSeatPointer = (e) => {
    if (rootRef.current && seatTooltipRef.current)
      seatTooltipRef.current.position.copy(
        rootRef.current.worldToLocal(e.point.clone())
      );
  };

  //the boxes I want to fit the camera on
  const meshRef = useRef(); // desk
  const tvScreenRef = useRef(); // tv screen
  const sofaRef = useRef(); // sofa
  const dartboardRef = useRef(); // the dartboard's face, centred on the bull

  //handle sit down
  useEffect(() => {
    const controls = cameraControlsRef.current;
    if (!controls) return;

    // a drag at the oche aims a dart, so the camera holds still there
    holdCamera(controls, seat === "darts");

    if (seat === null) {
      controls.reset(true);
      return;
    }
    // framed by the effect below, which also follows resizes
    if (seat === "darts") return;

    // Move target, angle and zoom together in one transition from wherever the
    // camera is. fitToBox used to snap instantly to the nearest axis first, which
    // from the chair side dropped the camera level with the desk, behind the shelf.
    const fitTarget = seat === "chair" ? meshRef.current : tvScreenRef.current;
    if (!fitTarget) return;
    const box = new THREE.Box3().setFromObject(fitTarget);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const { camera } = controls;
    const zoomToFit = (width, height) =>
      Math.min(
        (camera.right - camera.left) / width,
        (camera.top - camera.bottom) / height
      );

    if (seat === "chair") {
      // looks along +x, so the desk's depth (z) fills the screen width
      controls.setLookAt(-6.9, 2.3, -0.5, center.x, center.y, center.z, true);
      controls.zoomTo(zoomToFit(size.z, size.y), true);
    } else {
      // eye level from the sofa: a level look straight at the tv, which stays
      // centred. The camera stays outside the room the whole way, so it never
      // slices through furniture; the sofa corner behind you dissolves instead
      // (see sofaCornerMaterial). The tiny x offset keeps the azimuth just under
      // 2π, inside the controls' limits, instead of wrapping to 0.
      controls.setLookAt(
        center.x - 0.001,
        center.y,
        center.z + 8,
        center.x,
        center.y,
        center.z,
        true
      );
      // zoomed out so the tv takes about a third of the width and the room shows
      // around it. Raise the factor to zoom out further, lower it to zoom in.
      const sofaFraming = 3.2;
      controls.zoomTo(
        zoomToFit(size.x * sofaFraming, size.y * sofaFraming),
        true
      );
    }
  }, [seat, cameraControlsRef]);

  // at the oche: face the board where the darts HUD's layout keeps it, and keep it
  // framed when the window resizes
  const atDarts = seat === "darts";
  const canvasSize = useThree((state) => state.size);
  useEffect(() => {
    const controls = cameraControlsRef.current;
    if (!atDarts || !controls || !dartboardRef.current) return;
    const layout = dartsLayout({
      width: canvasSize.width,
      height: canvasSize.height,
      axis: timeAxisHeight(),
      phone: window.matchMedia("(max-width: 768px)").matches,
    });
    frameDartboard(controls, dartboardRef.current, layout.board);
  }, [atDarts, canvasSize.width, canvasSize.height, cameraControlsRef]);

  // the board's click target unmounts during the game, so its pointer-out never
  // comes; without this, "Play darts" would still show after leaving
  useEffect(() => {
    if (atDarts) setHoveredSeat(null);
  }, [atDarts]);

  // the darts HUD's Leave button
  useEffect(() => {
    const onLeave = () => setSeat((current) => (current === "darts" ? null : current));
    document.addEventListener("leaveDarts", onLeave);
    return () => document.removeEventListener("leaveDarts", onLeave);
  }, []);

  // dissolve the sofa corner while seated on the sofa. It fades as the view comes
  // down to eye level, where it would block the tv and the floor is too flat to
  // show its baked shadow, so the shadow never shows without it. Tilting the view
  // back down, or standing up, brings it back.
  useFrame((_, delta) => {
    const material = sofaCornerMaterial;
    const polar = cameraControlsRef.current?.polarAngle ?? 0;
    const target =
      seat === "sofa" ? 1 - THREE.MathUtils.smoothstep(polar, 1.35, 1.5) : 1;
    material.opacity = THREE.MathUtils.damp(material.opacity, target, 10, delta);
    // snap the tail, or alphaHash leaves a few speckles at 0.999
    if (Math.abs(material.opacity - target) < 0.005) material.opacity = target;
    material.visible = material.opacity > 0;
  });

  // a press that moves further than this (px) is a camera drag, not a click
  const CLICK_SLOP = 5;

  // clicking a seat sits on it; while seated, the handler below stands up instead
  const handleClickSeat = (name) => (e) => {
    if (!isStanding || e.delta > CLICK_SLOP) return;
    setSeat(name);
  };

  // the nav's chair and sofa buttons toggle their seat, and switch over from the other one
  const handleSeatNav = () => setSeat(seat === "chair" ? null : "chair");
  const handleSofaNav = () => setSeat(seat === "sofa" ? null : "sofa");

  // while seated, a click anywhere on the scene or Esc stands up. Listening on the
  // canvas leaves the tooltip dots and the monitor/laptop websites clickable.
  // At the oche a click throws a dart instead, so only Esc (or the HUD) leaves.
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    if (isStanding) return;
    const canvas = gl.domElement;
    let down = null;
    const onPointerDown = (e) => (down = { x: e.clientX, y: e.clientY });
    const onClick = (e) => {
      if (atDarts) return;
      const moved = down && Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved > CLICK_SLOP) return;
      setSeat(null);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setSeat(null);
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("click", onClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isStanding, atDarts, gl]);

  //tooltips functionality
  const handleActiveToolTip = (id) => {
    if (activeToolTip === id) {
      setActiveTooltip(null);
    } else {
      setActiveTooltip(id);
    }
  };

  //handle click outside tooltip
  const handleDocumentClick = () => {
    if (activeToolTip) {
      setActiveTooltip(null);
    }
  };
  useEffect(() => {
    document.addEventListener("click", handleDocumentClick);

    return () => {
      document.removeEventListener("click", handleDocumentClick);
    };
  }, [activeToolTip]);

  useEffect(() => {
    document.addEventListener("sitOnTheChair", handleSeatNav);
    document.addEventListener("sitOnTheSofa", handleSofaNav);
    console.log("event added");
    return () => {
      document.removeEventListener("sitOnTheChair", handleSeatNav);
      document.removeEventListener("sitOnTheSofa", handleSofaNav);
    };
  }, [seat]);

  //chair animation
  const topChairRef = useRef();
  useFrame((state, delta) => {
    const frequency = 1;
    const magnitude = -2;

    const rotationDelta =
      Math.sin(state.clock.elapsedTime * frequency) * magnitude * delta * 0.3;

    topChairRef.current.rotation.y += rotationDelta * 0.8;
  });

  //make sure the texture is properly loaded before rendering the model
  if (!loadedTexture) return null;

  return (
    <group ref={rootRef} {...props} dispose={null}>
      {/* TV SCREEN - custom plane */}
      <mesh ref={tvScreenRef} position={[-0.257, 1.248, -1.838]}>
        <planeGeometry args={[1.29, 0.78]} />
        <ShadersVideo src={"./video/text-video.webm"} />
      </mesh>

      {/* monitor - custom plane, sized and centred on the GLB monitorScreen (0.5996 x 0.3386) */}
      <mesh position={[1.74, 1.1853, -0.5018]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.5996, 0.3386]} />
        <meshBasicMaterial color={"black"} />
        {showMonitorSite && (
          <Html
            transform
            wrapperClass="htmlMonitorScreen"
            style={{
              width: "1920px",
              height: "1084px",
              border: "none",
              background: "#000000",
              overflow: "hidden",
              zIndex: 0,
            }}
            // 1920px * (0.1249 / 400) = 0.5996 world units, the screen's width
            distanceFactor={0.1249}
            position={[0, 0, 0.001]}
          >
            <iframe
              src="https://didierchifan.com/?embedded=1"
              title="didierchifan.com"
            />
          </Html>
        )}
      </mesh>

      {/* ipad */}

      {/* ipad screen - custom plane */}
      <mesh position={[1.444, 0.997, -1]} rotation={[1.57, 1.19, 6.28]}>
        <planeGeometry args={[0.273, 0.213]} />
        <meshBasicMaterial map={cvImage} side={THREE.DoubleSide} />
      </mesh>

      {/* screen */}
      <mesh
        geometry={nodes.ipadScreen.geometry}
        position={[1.444, 0.997, -1]}
        rotation={[0, 0, 1.194]}
        visible={false}
      >
        <meshBasicMaterial color={"blue"} />
      </mesh>

      {/* geometry */}
      <mesh
        geometry={nodes.appleIpad.geometry}
        material={bakedTexture}
        position={[1.444, 0.997, -1]}
        rotation={[0, 0, 1.194]}
        visible={true}
      />

      {/* irlo painting - custom texture */}
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.paintingIrlo001.geometry}
        material={paintingTexture}
        position={[1.986, 1.638, -0.502]}
        visible={false}
      />
      <mesh position={[1.977, 1.638, -0.502]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[1.49, 1.49, 1.49]} />
        <meshStandardMaterial side={THREE.DoubleSide} map={paintingTexture} />
      </mesh>
      <mesh
        geometry={nodes.paintingIrlo.geometry}
        material={bakedTexture}
        position={[1.986, 1.638, -0.502]}
        visible={true}
      >
        {activeToolTip != "irlo" ? (
          <Html
            center
            position={ROOM_OBJECTS.irlo.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("irlo")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.irlo.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("irlo")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.irlo.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "irlo" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.irlo.description}
        </Html>
      </mesh>
      {/* up | irlo painting */}
      {/* DESK GROUP FOR CLICK TO ZOOM */}
      <group ref={meshRef}>
        {/* displays with iframe on it */}
        <mesh
          position-x={1.5}
          position-y={1.1}
          position-z={-0.5}
          rotation={[0, 0, 0]}
          visible={false}
        >
          <boxGeometry args={[0.7, 0.8, 1.2]} />
          <meshStandardMaterial color={"black"} />
        </mesh>

        {/* macbook */}
        <mesh
          geometry={nodes.macbookScreen.geometry}
          material={new THREE.MeshBasicMaterial({ color: "black" })}
          position={[1.551, 0.885, -0.502]}
          rotation={[Math.PI / 2, -0.254, Math.PI / 2]}
        >
          <Html
            transform
            wrapperClass="htmlLaptopScreen"
            style={{
              width: "1280px",
              height: "800px",
              border: "none",
              borderRadius: "20px",
              background: "#000000",
              overflow: "hidden",
              zIndex: 0,
            }}
            distanceFactor={0.107}
            position={[0, 0, -0.001]}
            rotation-x={-1.57}
            className="hidden md:block"
          >
            <div className="hidden md:block" wrapperclass="iframe--div">
              {!inMacScreen && <iframe src="https://punctoranj.ro/" />}
            </div>
          </Html>
        </mesh>

        {/* monitor */}
        <mesh
          geometry={nodes.monitorScreen.geometry}
          material={new THREE.MeshBasicMaterial({ color: "black" })}
          position={[1.773, 0.943, -0.502]}
          rotation={[0, 1.571, 0]}
          visible={false}
        />

        {/* displays with iframe on it */}
        <mesh
          geometry={nodes.appleMacbookpro.geometry}
          material={bakedTexture}
          position={[1.449, 0.782, -0.502]}
          rotation={[0, -1.571, 0]}
        />

        {/* <mesh
          geometry={nodes.appleIphone.geometry}
          material={bakedTexture}
          position={[1.437, 0.93, -0.862]}
          rotation={[0, 0, 1.288]}
        /> */}
        <mesh
          geometry={nodes.appleMonitor.geometry}
          material={bakedTexture}
          position={[1.773, 0.943, -0.502]}
          rotation={[0, 1.571, 0]}
        />
      </group>
      {/* up| DESK GROUP FOR CLICK TO ZOOM */}
      <mesh
        geometry={nodes.plantVase.geometry}
        material={bakedTexture}
        position={[1.705, 0.81, -1.02]}
        scale={0.077}
      ></mesh>
      {/* down| OBJECT WITH DESCRIPTIONS */}
      <mesh
        onClick={handleClickSeat("chair")}
        ref={topChairRef}
        geometry={nodes.eamsChair.geometry}
        material={bakedTexture}
        position={[0.85, 0.556, -0.515]}
        onPointerOver={() => setHoveredSeat("chair")}
        onPointerOut={unhover("chair")}
        onPointerMove={trackSeatPointer}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.eamsChairBottom.geometry}
        material={bakedTexture}
        position={[0.916, 0.046, -0.514]}
      />
      {/* iphone */}
      {/* <mesh
        geometry={nodes.iphoneScreen.geometry}
        material={bakedTexture}
        position={[1.427, 0.893, -0.862]}
        rotation={[0, 0, 1.288]}
      ></mesh> */}
      {/* tv description*/}
      <mesh
        geometry={nodes.tv.geometry}
        material={bakedTexture}
        position={[-0.257, 1.248, -1.841]}
      >
        {activeToolTip != "tv" ? (
          <Html
            center
            position={ROOM_OBJECTS.tv.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("tv")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.tv.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("tv")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.tv.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "tv" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.tv.description}
        </Html>
      </mesh>
      {/* up | tv */}
      {/* down | couch area */}
      <mesh
        geometry={nodes.ikeaBedsideTable.geometry}
        material={sofaCornerMaterial}
        position={[-1.849, 0.097, 1.422]}
        rotation={[0, Math.PI / 2, 0]}
      >
        {/* hidden on the sofa, where the side table has dissolved */}
        {seat !== "sofa" &&
          (activeToolTip != "couch" ? (
            <Html
              center
              position={ROOM_OBJECTS.ikeaCouch.buttonPosition}
              distanceFactor={0.003}
            >
              <div
                onClick={() => handleActiveToolTip("couch")}
                style={{ cursor: "pointer" }}
                className="w-5 h-5 rounded-full bg-orange-500"
              ></div>
            </Html>
          ) : (
            <Html
              center
              position={ROOM_OBJECTS.ikeaCouch.buttonPosition}
              distanceFactor={0.003}
            >
              <div
                onClick={() => handleActiveToolTip("couch")}
                style={{ cursor: "pointer" }}
                className="w-5 h-5 rounded-full bg-blue-600"
              ></div>
            </Html>
          ))}

        <Html
          center
          position={ROOM_OBJECTS.ikeaCouch.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "couch" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.ikeaCouch.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.appleRemote.geometry}
        material={sofaCornerMaterial}
        position={[-1.862, 0.541, 1.347]}
        rotation={[0, 0.093, 0]}
      />
      <mesh
        ref={sofaRef}
        onClick={handleClickSeat("sofa")}
        geometry={nodes.sofa.geometry}
        material={sofaCornerMaterial}
        position={[0.087, 0.65, 2.024]}
        rotation={[1.889, 0, 0]}
        scale={[0.401, 0.221, 0.276]}
        onPointerOver={() => setHoveredSeat("sofa")}
        onPointerOut={unhover("sofa")}
        onPointerMove={trackSeatPointer}
      />
      <mesh
        geometry={nodes.cup.geometry}
        material={sofaCornerMaterial}
        position={[-1.771, 0.568, 1.355]}
      />
      {/* up | couch area */}
      {/* down | bookshelf area */}
      <mesh
        geometry={nodes.enetriShelf.geometry}
        material={bakedTexture}
        position={[-2.021, 0.829, -0.526]}
        visible={true}
      >
        {activeToolTip != "enetri" ? (
          <Html
            center
            position={ROOM_OBJECTS.enetriShelf.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("enetri")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.enetriShelf.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("enetri")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.enetriShelf.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "enetri" ? "label" : "hidden"}
        >
          IKEA VINTAGE ENETRI SHELF
          <br />
          IKEA ACKJA LAMP
          <br />
          PROJECT-PARA SCULPTURE
          <br />
          RANDOM BOOKS that I never finished reading
        </Html>
      </mesh>
      <mesh
        geometry={nodes.ikeaLamp.geometry}
        material={bakedTexture}
        position={[-2.057, 1.536, -0.356]}
      />
      <mesh
        geometry={nodes.enetriBooks.geometry}
        material={bakedTexture}
        position={[-2.03, 0.566, -0.487]}
        rotation={[0, 1.571, 0]}
        visible={true}
      >
        {activeToolTip != "snowboard" ? (
          <Html
            center
            position={ROOM_OBJECTS.snowboard.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("snowboard")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.snowboard.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("snowboard")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}
        <Html
          center
          position={ROOM_OBJECTS.snowboard.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "snowboard" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.snowboard.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.decor.geometry}
        material={bakedTexture}
        position={[-2.017, 0.75, -0.337]}
        rotation={[0, 0.426, 0]}
        material-side={THREE.DoubleSide}
      />
      {/* up | bookshelf area */}
      {/* down | ikea donut */}
      <mesh
        geometry={nodes.ikeaDonut.geometry}
        position={[-1.326, 1.924, -1.933]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <meshStandardMaterial color={"orange"} />
      </mesh>
      {/* up | ikea donut */}
      {/* down | snowboarding setup */}
      <mesh
        geometry={nodes.bataleon.geometry}
        material={bataleonMaterial}
        position={[-1.902, 1.325, -1.963]}
        rotation={[Math.PI / 2, Math.PI / 2, 0]}
        visible
      ></mesh>
      {/* up | snowboarding setup */}
      {/* down | chessboard  */}
      <mesh
        geometry={nodes.chessBoard002.geometry}
        material={bakedTexture}
        position={[1.199, 1.768, -1.939]}
        rotation={[1.432, 0, 0]}
      ></mesh>
      <mesh
        geometry={nodes.chessBoard.geometry}
        material={bakedTexture}
        position={[1.199, 1.768, -1.939]}
        rotation={[1.432, 0, 0]}
      />
      {/* up | chessboard  */}
      {/* down | chessbooks */}
      <mesh
        geometry={nodes.booksChess.geometry}
        material={bakedTexture}
        position={[1.356, 1.243, -1.708]}
      >
        {activeToolTip != "chessbooks" ? (
          <Html
            center
            position={ROOM_OBJECTS.chessBooks.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("chessbooks")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.chessBooks.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("chessbooks")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.chessBooks.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "chessbooks" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.chessBooks.description}
        </Html>
      </mesh>
      {/* up | chessbooks */}
      {/* down | architecture books */}
      <mesh
        geometry={nodes.booksArchitecture.geometry}
        material={bakedTexture}
        position={[1.216, 0.924, -1.707]}
      >
        {activeToolTip != "architecture" ? (
          <Html
            center
            position={ROOM_OBJECTS.architectureBooks.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("architecture")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.architectureBooks.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("architecture")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.architectureBooks.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "architecture" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.architectureBooks.description}
        </Html>
      </mesh>
      {/* up | architecture books */}
      {/* down | philosofy,biofrafy books */}
      <mesh
        geometry={nodes.booksPhilosofy.geometry}
        material={bakedTexture}
        position={[1.178, 0.54, -1.708]}
      >
        {activeToolTip != "books" ? (
          <Html
            center
            position={ROOM_OBJECTS.allBooks.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("books")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.allBooks.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("books")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.allBooks.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "books" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.allBooks.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.booksBiographies.geometry}
        material={bakedTexture}
        position={[1.167, 0.201, -1.708]}
      />
      {/* up | philosofy, biography books  */}
      {/* down | turntable  */}
      <mesh
        geometry={nodes.turntable.geometry}
        material={bakedTexture}
        position={[-1.34, 0.837, -1.849]}
      >
        {activeToolTip != "music" ? (
          <Html
            center
            position={ROOM_OBJECTS.music.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("music")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.music.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("music")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.music.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "music" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.music.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.vinyls.geometry}
        material={bakedTexture}
        position={[-1.32, 0.38, -1.76]}
      />
      {/* up | turntable  */}
      {/* down | apple homepod */}
      <mesh
        geometry={nodes.appleHomepod.geometry}
        material={bakedTexture}
        position={[-0.693, 0.449, -1.846]}
      >
        {activeToolTip != "tvStand" ? (
          <Html
            center
            position={ROOM_OBJECTS.tvStand.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("tvStand")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.tvStand.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("tvStand")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.tvStand.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "tvStand" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.tvStand.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.appleTV.geometry}
        material={bakedTexture}
        position={[-0.864, 0.416, -1.856]}
      />
      {/* up | apple homepod */}
      {/* down | f1 lego */}
      <mesh
        geometry={nodes.legoF1.geometry}
        material={bakedTexture}
        position={[-0.038, 0.46, -1.817]}
        rotation={[0, -1.571, 0]}
      >
        {activeToolTip != "f1" ? (
          <Html
            center
            position={ROOM_OBJECTS.mcLaren.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("f1")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.mcLaren.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("f1")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.mcLaren.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "f1" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.mcLaren.description}
        </Html>
      </mesh>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.legof1Tires.geometry}
        material={bakedTexture}
        position={[-0.122, 0.445, -1.742]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[0.045, 0.022, 0.045]}
      />
      {/* up | f1 lego */}
      {/* down | catan */}
      <mesh
        geometry={nodes.catan.geometry}
        material={bakedTexture}
        position={[1.028, 1.257, -1.688]}
      >
        {activeToolTip != "catan" ? (
          <Html
            center
            position={ROOM_OBJECTS.catan.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("catan")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500 z-0"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.catan.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("catan")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600 z-0"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.catan.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "catan" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.catan.description}
        </Html>
      </mesh>
      {/* up | catan */}
      <mesh
        geometry={nodes.paintingsPacea.geometry}
        material={bakedTexture}
      ></mesh>
      <mesh
        geometry={nodes.ikeaTable.geometry}
        material={bakedTexture}
        position={[-0.224, 0.023, 0.408]}
        rotation={[0.132, -0.445, -0.121]}
      ></mesh>
      <mesh
        geometry={nodes.legoVan.geometry}
        material={bakedTexture}
        position={[-0.346, 0.071, -1.65]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={0.021}
      />
      <mesh
        geometry={nodes.boardgames.geometry}
        material={bakedTexture}
        position={[-0.211, 0.191, -1.733]}
        rotation={[0, Math.PI / 2, 0]}
      >
        {activeToolTip != "boardgames" ? (
          <Html
            center
            position={ROOM_OBJECTS.boardgames.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("boardgames")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.boardgames.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("boardgames")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.boardgames.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "boardgames" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.boardgames.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.oziCat.geometry}
        material={bakedTexture}
        position={[-0.579, 0.174, -0.477]}
        rotation={[0, -0.557, 0]}
      >
        {activeToolTip != "ozi" ? (
          <Html
            center
            position={ROOM_OBJECTS.ozi.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("ozi")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.ozi.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("ozi")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.ozi.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "ozi" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.ozi.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.floor.geometry}
        material={bakedTexture}
        position={[0, 0, 0.021]}
      />
      <mesh
        geometry={nodes.walls.geometry}
        material={bakedTexture}
        position={[-0.151, 1.503, -2.083]}
        scale={[1, 1, 1.022]}
      />
      <mesh
        geometry={nodes.enetriShelf001.geometry}
        material={bakedTexture}
        position={[-2.021, 1.75, -0.526]}
        visible={true}
      />
      <mesh
        geometry={nodes.ikeaDoubleShelf008.geometry}
        material={bakedTexture}
        position={[1.19, 0.75, -1.801]}
      >
        {activeToolTip != "chessboard" ? (
          <Html
            center
            position={ROOM_OBJECTS.chessboard.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("chessboard")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.chessboard.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("chessboard")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.chessboard.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "chessboard" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.chessboard.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.turntableSpeakers.geometry}
        material={bakedTexture}
        position={[0.257, 0.184, -1.606]}
      />
      <mesh
        geometry={nodes.ikeaSimpleShelf.geometry}
        material={bakedTexture}
        position={[-0.311, 0.2, -1.772]}
      />
      <mesh
        geometry={nodes.blueLamp.geometry}
        material={bakedTexture}
        position={[1.759, 1.08, -0.04]}
      />
      <mesh
        geometry={nodes.desk.geometry}
        material={bakedTexture}
        position={[1.794, 0.053, 0.129]}
      >
        {activeToolTip != "desk" ? (
          <Html
            center
            position={ROOM_OBJECTS.desk.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("desk")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.desk.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("desk")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}
        <Html
          center
          position={ROOM_OBJECTS.desk.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "desk" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.desk.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.ikeaMonitorStand.geometry}
        material={bakedTexture}
        position={[1.692, 0.827, -0.502]}
      />
      <mesh
        geometry={nodes.smallPlant.geometry}
        material={bakedTexture}
        position={[1.706, 0.831, -1.02]}
      />
      <mesh
        geometry={nodes.carpet.geometry}
        material={bakedTexture}
        position={[-0.464, 0.004, -0.497]}
      />
      <mesh
        geometry={nodes.darts001.geometry}
        material={bakedTexture}
        position={[1.973, 1.836, 0.744]}
      >
        {/* hidden at the oche, where it would float over the game */}
        {!atDarts && (activeToolTip != "pacea" ? (
          <Html
            center
            position={ROOM_OBJECTS.pacea.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("pacea")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.pacea.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("pacea")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        ))}
        <Html
          center
          position={ROOM_OBJECTS.pacea.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "pacea" && !atDarts ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.pacea.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.sectionPlanes002.geometry}
        material={bakedTexture}
        position={[2.097, 1.448, 0.062]}
      />
      <mesh
        geometry={nodes.darts.geometry}
        material={bakedTexture}
        position={[1.973, 1.836, 0.744]}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.ikeaVase.geometry}
        material={bakedTexture}
        position={[0.142, 0.605, 0.696]}
        rotation={[-Math.PI, 0.546, -Math.PI]}
      >
        {activeToolTip != "table" ? (
          <Html
            center
            position={ROOM_OBJECTS.coffeeTable.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("table")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.coffeeTable.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("table")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.coffeeTable.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "table" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.coffeeTable.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.tableBooks.geometry}
        material={bakedTexture}
        position={[-0.062, 0.529, 0.634]}
        rotation={[-Math.PI, 0.016, -Math.PI]}
      />
      <mesh
        geometry={nodes.legoFlowers.geometry}
        material={bakedTexture}
        position={[0.15, 0.781, 0.661]}
        rotation={[2.679, 1.315, -2.894]}
      />
      <mesh
        geometry={nodes.monstera.geometry}
        material={sofaCornerMaterial}
        position={[1.587, 0.222, 1.673]}
        material-side={THREE.DoubleSide}
      />
      <mesh
        geometry={nodes.coffeeShader.geometry}
        material={sofaCornerMaterial}
        position={[-1.771, 0.586, 1.355]}
      />
      <mesh
        geometry={nodes.emissivePaintingLamp.geometry}
        material={bakedTexture}
        position={[1.854, 2.636, -0.503]}
      />
      <mesh
        geometry={nodes.donutCable.geometry}
        material={bakedTexture}
        position={[-1.306, 0.712, -1.98]}
        rotation={[0, 0, -1.58]}
      />
      {/* the darts left in the board; they're yours to throw at the oche */}
      <mesh
        geometry={nodes.dartsArrows.geometry}
        material={bakedTexture}
        position={[1.781, 1.824, 0.806]}
        rotation={[-Math.PI / 2, -1.52, 0]}
        visible={!atDarts}
      />

      {/* the dartboard, playable: hover it for "Play darts", click to throw */}
      <DartsBoard
        active={atDarts}
        boardRef={dartboardRef}
        hitRadius={BOARD.radius + (isDesktop ? 0.05 : 0.16)}
        targetProps={{
          onClick: handleClickSeat("darts"),
          onPointerOver: () => setHoveredSeat("darts"),
          onPointerOut: unhover("darts"),
          onPointerMove: trackSeatPointer,
        }}
      />
      <mesh
        geometry={nodes.turntableStand.geometry}
        material={bakedTexture}
        position={[-1.34, 0.147, -1.76]}
      >
        {activeToolTip != "donut" ? (
          <Html
            center
            position={ROOM_OBJECTS.donut.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("donut")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-orange-500"
            ></div>
          </Html>
        ) : (
          <Html
            center
            position={ROOM_OBJECTS.donut.buttonPosition}
            distanceFactor={0.003}
          >
            <div
              onClick={() => handleActiveToolTip("donut")}
              style={{ cursor: "pointer" }}
              className="w-5 h-5 rounded-full bg-blue-600"
            ></div>
          </Html>
        )}

        <Html
          center
          position={ROOM_OBJECTS.donut.tooltipPosition}
          distanceFactor={0.003}
          wrapperClass={activeToolTip === "donut" ? "label" : "hidden"}
        >
          {ROOM_OBJECTS.donut.description}
        </Html>
      </mesh>
      <mesh
        geometry={nodes.plinta.geometry}
        material={bakedTexture}
        position={[1.989, 0.12, 2.14]}
      />
      <mesh
        geometry={nodes.blueLampLight.geometry}
        material={bakedTexture}
        position={[1.759, 1.117, -0.04]}
      />
      <mesh
        geometry={nodes.emissivePaintingLamp.geometry}
        material={bakedTexture}
        position={[1.854, 2.636, -0.503]}
      />
      <mesh
        geometry={nodes.lamp.geometry}
        material={bakedTexture}
        position={[1.953, 2.649, -0.503]}
      />

      {/* "Click to sit" tooltip, beside the pointer while it's over the chair or sofa
          ("Play darts" over the dartboard).
          Its wrapper sits right under the pointer, so it must let the pointer through to
          the canvas: drei's pointerEvents prop only applies in transform mode, hence the style */}
      <group ref={seatTooltipRef}>
        <Html style={{ pointerEvents: "none" }} zIndexRange={[20, 0]}>
          <div
            aria-hidden="true"
            className={`pointer-events-none translate-x-4 translate-y-3.5 whitespace-nowrap rounded-md bg-[#181818] px-2.5 py-1.5 text-sm text-[#f5f5f7] antialiased select-none transition-opacity duration-150 ease-out ${
              isStanding && hoveredSeat !== null ? "opacity-100" : "opacity-0"
            }`}
          >
            {seatLabel.current}
          </div>
        </Html>
      </group>
    </group>
  );
}

useGLTF.preload("/isometric-room/3d-model/room-components.glb");
// preloaded so it doesn't add a step to the suspense waterfall of the textures above
useTexture.preload(BATALEON_TEXTURE);
