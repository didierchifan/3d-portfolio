import { JetBrains_Mono } from "next/font/google";

/** The homepage's face: JetBrains Mono, variable (all weights from one woff2), self-hosted by next/font. */
export const mono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});
