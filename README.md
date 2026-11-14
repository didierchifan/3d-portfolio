This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Time axis and time travel

`/architecture` (2018, the architecture master degree), `/` (2022, discovering WebGL) and `/present` (2026, building websites) sit on a time axis at the bottom of the screen; moving between them plays a horizontal page transition. The eras are in `app/components/time-travel/stations.js`. The axis is scaled so an era's neighbors are always on screen; eras further away run off past its faded ends.

The transition's look is one config file, `app/components/time-travel/travel.config.json`. To change it, run `npm run dev`: on `/` and `/architecture` a collapsed "Time travel" leva panel (dev only) holds every knob. Changes apply to the next trip; "new variation" draws a seeded config and travels; "save to config file" rewrites `travel.config.json`, which is what production ships. For side-by-side exploring there is also a lab at [http://localhost:3000/lab/time-travel](http://localhost:3000/lab/time-travel) (dev only): click the stage for a new variation, press S to save. It keeps a history of saved variations in `app/lab/time-travel/saved.json` (not committed).

## Present

`/present` shows five recent websites on one desktop screen. The sites, their copy and their screenshots are in `app/present/projects.js` and `app/present/shots/` (2400px wide captures of the live sites).

The layout was decided on 2026-11-14 by comparing four directions side by side in a throwaway prototype:

- Direction: **Index**. The names are the page; one large preview rolls to whichever site is hovered or focused.
- Names: Archivo 620 at 78% width, `min(6.4cqh, 3.3cqw)`, tracking −0.015em. Muted until a site is up, ink when it is (150ms color change).
- Preview: a 16:10 frame, 10px radius, layered shadow. Its caption (one line and the domain ↗) rolls with it.
- Motion: the preview reel and a small orange needle glide together, 560ms `cubic-bezier(0.65, 0, 0.35, 1)` (the axis's own glide). Instant on keyboard focus; none under reduced motion.
- Touch: the first tap brings a site up, the second opens it. Phones get a scrolling list, each row with its own screenshot.
- Tone: paper.
- Rejected: **Strips** (all five as full-height panels, the hovered one opening wide): the closed panels crop the screenshots into slivers. **Isometric** (screens lying on an isometric floor, lifting on hover): the screenshots read at an angle and the floor only works on desktop. **Sheet** (a 3×2 contact sheet): clean, but the least memorable.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
