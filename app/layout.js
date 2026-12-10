import { Archivo, Inter } from "next/font/google";
import "./globals.css";
import TimeTravel from "./components/time-travel/TimeTravel";

// Also as --font-inter, for text inside pages that set their own face (the homepage's slide).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

// The time travel's display face: its width axis lets a year squeeze and stretch. Not preloaded; the
// travel engine fetches it on idle, before the first trip.
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  preload: false,
  display: "swap",
});

export const metadata = {
  title: "Didier Chifan | Portfolio",
  description: "Dynamic 3D Web Developer Showcase. Explore!",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className={`${inter.className} ${inter.variable}`}>
        <TimeTravel>{children}</TimeTravel>
      </body>
    </html>
  );
}
