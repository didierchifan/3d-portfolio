/** @type {import('tailwindcss').Config} */
module.exports = {
  // `dark:` applies under a `.dark` class, not the system's setting: the homepage is dark whatever
  // the phone's theme, and its slide (app/components/liquid-glass) takes its dark look from `.dark`.
  darkMode: "selector",
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-conic":
          "conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
      },
    },
  },
  plugins: [],
};
