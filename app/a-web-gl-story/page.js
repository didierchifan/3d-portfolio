import Room from "./Room";
import "./room.css";

export const metadata = {
  title: "A WebGL Story | Didier Chifan",
  description: "An isometric room in 3D, built with Next.js, React Three Fiber and Blender, to play with in the browser.",
};

/** 2022 on the time axis: the room. It was the homepage until the dithered axis took "/". */
export default function AWebGLStoryPage() {
  return <Room />;
}
