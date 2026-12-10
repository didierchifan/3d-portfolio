import Link from "next/link";
import AboutMe from "../navigation-icons/about-me.svg";
import Shaders from "../navigation-icons/shaders.svg";
import MainLight from "../navigation-icons/main-light.svg";
import DonutLight from "../navigation-icons/donut.svg";
import AckjaLight from "../navigation-icons/akja.svg";
import WallLight from "../navigation-icons/wall-lamp.svg";
import TvLight from "../navigation-icons/tv.svg";
import ChairNav from "../navigation-icons/chair.svg";
import SofaNav from "../navigation-icons/sofa.svg";

import { useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

// Intro walkthrough: once the room has settled, each button lights up in turn
// with its tooltip open, so visitors learn what every button does.
const INTRO_DELAY_MS = 2000;
const INTRO_STEP_MS = 1000; // long enough to read one tooltip
const INTRO_STEPS = 10; // 9 sidebar buttons + the CV button

// The walkthrough opens a visit: it plays once per page load, and only when the
// site was opened on this page. Arriving later by time travel or the back button
// skips it. Module state survives client-side navigation and resets on a reload.
let introClaimed = false;

function claimIntro(pathname) {
  if (introClaimed) return false;
  introClaimed = true;
  const landing = performance.getEntriesByType("navigation")[0];
  return !landing || new URL(landing.name).pathname === pathname;
}

export default function Navigation() {
  const [introIndex, setIntroIndex] = useState(null);
  const introTimer = useRef(null);
  const pathname = usePathname();
  // claimed once per mount, so StrictMode's dev re-run of the effect keeps it
  const playsIntro = useRef(null);

  useEffect(() => {
    if (playsIntro.current === null) playsIntro.current = claimIntro(pathname);
    if (!playsIntro.current) return;

    let step = 0;
    const advance = () => {
      if (step === INTRO_STEPS) {
        setIntroIndex(null);
        return;
      }
      setIntroIndex(step);
      step += 1;
      introTimer.current = setTimeout(advance, INTRO_STEP_MS);
    };
    introTimer.current = setTimeout(advance, INTRO_DELAY_MS);

    return () => clearTimeout(introTimer.current);
  }, [pathname]);

  // the visitor takes over: hovering the nav ends the walkthrough,
  // so two tooltips are never open at once
  const stopIntro = () => {
    clearTimeout(introTimer.current);
    setIntroIndex(null);
  };

  const navButtonClass = (index) =>
    `tooltip-container ${
      introIndex === index ? "bg-orange-500" : "bg-white"
    } hover:bg-orange-500 w-12 h-12 rounded-md flex items-center justify-center transition-[background-color,transform] duration-150 ease-out active:scale-[0.96]`;

  const handleAmbientLightClick = (e) => {
    const event = new CustomEvent("mainLightButtonClick", {
      detail: { mainLightClicked: true },
    });
    window.dispatchEvent(event);
  };

  const handleDonutLightClick = (e) => {
    const event = new CustomEvent("donutLightButtonClick", {
      detail: { donutLightClicked: true },
    });
    window.dispatchEvent(event);
  };

  const handleLampLight = (e) => {
    const event = new CustomEvent("lampLightButtonClick", {
      detail: { lampLightClicked: true },
    });
    window.dispatchEvent(event);
  };

  const handlePaintLampLight = (e) => {
    const event = new CustomEvent("paintLampLightButtonClick", {
      detail: { paintLampLightClicked: true },
    });
    window.dispatchEvent(event);
  };

  const handleTvLight = (e) => {
    const event = new CustomEvent("tvLightButtonClick", {
      detail: { tvLightClicked: true },
    });
    window.dispatchEvent(event);
  };

  const takeASeatEvent = new Event("sitOnTheChair");
  const sitOnTheSofaEvent = new Event("sitOnTheSofa");

  // sounds
  const shadersSound = useRef(null);
  const neon = useRef(null);
  const router = useRouter();

  // async sound + routing
  const playOnClick = () => {
    const audio = shadersSound.current;
    console.log("button clicked");
    if (audio) {
      audio
        .play()
        .then(() => {
          // Wait for the audio to finish playing
          audio.onended = () => {
            router.push("./shaders-library");
          };
        })
        .catch((error) => console.log("Playback prevented:", error));
    }
  };

  // simple sound on click
  const playNeon = () => {
    const sound = neon.current;
    if (sound) {
      sound.play().catch((error) => console.log("Playback prevented ", error));
    }
  };

  const handleAmbientLightandPlaySound = (e) => {
    handleAmbientLightClick(e), playNeon(e);
  };

  const donut = useRef();
  const playDonut = () => {
    const sound = donut.current;
    if (sound) {
      sound.play().catch((error) => console.log("Playback prevented", error));
    }
  };

  const handleDonutLightandPlayDonut = (e) => {
    handleDonutLightClick(e), playDonut(e);
  };

  const chairSound = useRef();
  const playChair = () => {
    const sound = chairSound.current;
    if (sound) {
      sound.play().catch((error) => console.log("Playbacik prevented:", error));
    }
  };

  const tvSound = useRef();
  const playTvSound = () => {
    const sound = tvSound.current;
    if (sound) {
      sound.play().catch((error) => console.log("Playback prevented:", error));
    }
  };
  const handleTvAndPlayTvSound = (e) => {
    handleTvLight(e), playTvSound(e);
  };

  const wallLampSound = useRef();
  const playWallLamp = () => {
    const sound = wallLampSound.current;
    if (sound)
      sound.play().catch((error) => console.log("Playback prevented:", error));
  };

  const handleWallLampAndPlayWallLampSound = (e) => {
    handlePaintLampLight(e), playWallLamp();
  };

  const lampSound = useRef();
  const playLampSound = () => {
    const sound = lampSound.current;
    if (sound) {
      sound.play().catch((error) => console.log("Playback prevented:", error));
    }
  };
  const handleLampSoundandPlayLampSound = (e) => {
    handleLampLight(e), playLampSound(e);
  };

  return (
    <>
      {/* web nav */}
      <Link
        href="https://drive.google.com/file/d/1HahMIX8tY6ao-LvL_BmYGU7sJRgr4P4Z/view"
        atl="Didier Chifan resume for download"
        target="_blank"
      >
        <div
          style={{ right: "1.25rem", position: "absolute", zIndex: 1 }}
          data-tooltip="Open my CV in a new tab"
          data-tooltip-open={introIndex === 9}
          onPointerEnter={stopIntro}
          className={`${navButtonClass(9)} tooltip-left top-10 right-10`}
        >
          <span style={{ color: "#181818", fontWeight: "bold" }}>CV</span>
        </div>
      </Link>

      <div
        style={{ backgroundColor: "#181818" }}
        className="flex flex-col gap-10"
        onPointerEnter={stopIntro}
      >
        {/* about me + shaders sections */}
        <div className="mb-auto self-start flex flex-col gap-10 mt-10 pl-5">
          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Read about me"
            data-tooltip-open={introIndex === 0}
            // its tooltip opens on the row of the room's Home crumbs, which give way (room.css)
            data-top-row=""
            className={navButtonClass(0)}
          >
            <Link href="./about-me">
              <AboutMe fill="#181818" className="w-10 h-10" />
            </Link>
          </div>

          {/* SHADERS LIBRARY ROUTER => async sound */}
          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Explore my shader library"
            data-tooltip-open={introIndex === 1}
            className={navButtonClass(1)}
            onClick={playOnClick}
          >
            <audio ref={shadersSound}>
              <source src="sounds/shaders-sound.wav" type="audio/wav" />
              Your browser does not support the audio file.
            </audio>
            <Link href="./shaders-library">
              <Shaders fill="#181818" className="w-10 h-10" />
            </Link>
          </div>
        </div>

        {/* experience tweaks */}
        <div className="flex flex-col gap-10 pl-5 pr-5 mb-10">
          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Turn the main light on or off"
            data-tooltip-open={introIndex === 2}
            className={navButtonClass(2)}
            onClick={handleAmbientLightandPlaySound}
          >
            <audio ref={neon}>
              <source src="sounds/neon.wav" type="audio/wav" />
              Your browser does not support the audio file.
            </audio>

            <MainLight fill="#181818" className="w-10 h-10" />
          </div>
          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Turn the donut lamp on or off"
            data-tooltip-open={introIndex === 3}
            className={navButtonClass(3)}
            onClick={handleDonutLightandPlayDonut}
          >
            <audio ref={donut}>
              <source src="sounds/donut.wav" type="audio/wav" />
              Your browser does not support the audio file.
            </audio>

            <DonutLight fill="#181818" className="w-10 h-10" />
          </div>
          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Turn the Akja lamp on or off"
            data-tooltip-open={introIndex === 4}
            className={navButtonClass(4)}
            onClick={handleLampSoundandPlayLampSound}
          >
            <audio ref={lampSound}>
              <source src="sounds/ackja.wav" type="audio/wav" />
              Your browser does not support the audio file.
            </audio>
            <AckjaLight fill="#181818" className="w-10 h-10" />
          </div>
          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Turn the wall lamp on or off"
            data-tooltip-open={introIndex === 5}
            className={navButtonClass(5)}
            onClick={handleWallLampAndPlayWallLampSound}
          >
            <audio ref={wallLampSound}>
              <source src="sounds/wall-lamp.wav" type="audio/wav" />
              Your browser does not support the audio file.
            </audio>
            <WallLight fill="#181818" className="w-10 h-10 " />
          </div>

          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Turn the TV backlight on or off"
            data-tooltip-open={introIndex === 6}
            className={navButtonClass(6)}
            onClick={handleTvAndPlayTvSound}
          >
            <audio ref={tvSound}>
              <source src="sounds/tv.wav" type="audio/wav" />
              Your browser does not support the audio file.
            </audio>
            <TvLight fill="#181818" className="w-10 h-10 " />
          </div>

          <div
            // style={{ backgroundColor: "#F5F5F7" }}
            data-tooltip="Take a seat at the desk"
            data-tooltip-open={introIndex === 7}
            className={navButtonClass(7)}
            onClick={() => {
              document.dispatchEvent(takeASeatEvent);
              playChair();
            }}
          >
            <audio ref={chairSound}>
              <source src="sounds/chair.wav" type="audio/wav" />
              Your browser does not support the audio file.
            </audio>

            <ChairNav fill="#181818" className="w-10 h-10 " />
          </div>

          <div
            data-tooltip="Sit on the sofa"
            data-tooltip-open={introIndex === 8}
            className={navButtonClass(8)}
            onClick={() => {
              document.dispatchEvent(sitOnTheSofaEvent);
              playChair();
            }}
          >
            <SofaNav fill="#181818" className="w-10 h-10 " />
          </div>
        </div>
      </div>
    </>
  );
}
