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

## Homepage

`/` is a Bayer-dithered field that answers the pointer, with the time axis across the middle of the screen (`app/components/home/`). Drag, scroll or use the arrow keys to slide an era under the needle. Click an era, or press Enter, to travel there: a hole opens under the needle, the camera falls through a dithered tube, and the era's page loads. Every setting is in `app/components/home/config.json`. To change them, run `npm run dev` and open [http://localhost:3000/controls](http://localhost:3000/controls) (dev only). It is the homepage with its leva panel on top, and no other address shows that panel. "save" in Look rewrites `config.json`, which is what `/` ships, and adds it to the saved list down the left (`saved.json`). Clicking a saved entry applies it. A trip from `/controls` lands on the real era page, and that page's Home link leads back to `/controls`.

## Time axis and time travel

`/m-arch` (2018, M.Arch.), `/teaching` (2019), `/ping-pong-6` (2020, PingPong+6), `/punctoranj` (2021, PUNCTORANJ), `/a-web-gl-story` (2022, A WebGL Story: the isometric room that used to be the homepage), `/dj-ing` (2024, DJ-ing) and `/building-websites` (2026, building websites) sit on a time axis at the bottom of the screen; moving between them plays a horizontal page transition. The eras are in `app/components/time-travel/stations.js`. The axis is scaled so an era's neighbors are always on screen; eras further away run off past its faded ends. Each era's address is its name on the homepage's axis in kebab-case (aWebGLStory → `/a-web-gl-story`). The old addresses (`/architecture`, `/pingpong`, `/dj`, `/present`) redirect to the new ones (`next.config.mjs`). `/dj-ing` is a placeholder for now: one centered word, SOON (`app/components/soon/`). Its `ready: "paint"`, like `/punctoranj`'s, lets a trip reveal it after its first frames, since there is no image to wait for.

Every era has its dot and its year in bold under the ruler, and a title above it. No two titles ever overlap: `app/components/time-travel/titles.js` places them for the current era. The current title reads rightwards from the needle (in full only when it ends short of the next era). Then, nearest first on each side, every other title reads toward the needle when it has room, away from it when it would run into a nearer title, and is left out (dot and year stay) when it fits neither way. The layout is computed for the narrowest desktop axis, from estimated text widths, so the server renders exactly what the client keeps. Phones name only the current era. On 2026-11-15 every era page was checked in a browser at 1440, 1024, 800, 390 and 360px wide: no two pieces of axis text intersect, and the needle crosses none.

An era can also be a `range` of years (none is today). The axis then grows a lane above the titles and draws the range the way an architect dimensions a length: a dimension line from the first year to the last, short extension lines and 45° ticks at the ends, and the era's name written into a break in the line. Year eras inside the range keep their own titles below it. While that era is current, the line is orange and the needle steps aside. The ruler rests on the middle of the range, and trips aim there too. The travel cover writes the range ("2019–2022") and counts years from each era's first year. A range page can mark one date inside its range on the axis (`markYear` in `app/components/time-travel/ready.js`). A page with an entrance animation waits for a trip's intro before playing it (`whenArrived`).

The transition's look is one config file, `app/components/time-travel/travel.config.json`, and the knob defaults in `config.js` match it. To change it, run `npm run dev` and open the lab at [http://localhost:3000/lab/time-travel](http://localhost:3000/lab/time-travel) (dev only): click the stage for a new variation, press S to save. Saving rewrites `travel.config.json`, which is what production ships. It keeps a history of saved variations in `app/lab/time-travel/saved.json` (not committed).

## Present

`/building-websites` shows five recent websites on one desktop screen. The sites, their copy and their screenshots are in `app/building-websites/projects.js` and `app/building-websites/shots/` (2400px wide captures of the live sites).

The layout was decided on 2026-11-14 by comparing four directions side by side in a throwaway prototype:

- Direction: **Index**. The names are the page; one large preview rolls to whichever site is hovered or focused.
- Names: Archivo 620 at 78% width, `min(6.4cqh, 3.3cqw)`, tracking −0.015em. Muted until a site is up, ink when it is (150ms color change).
- Preview: a 16:10 frame, 10px radius, layered shadow. Its caption (one line and the domain ↗) rolls with it.
- Motion: the preview reel and a small orange needle glide together, 560ms `cubic-bezier(0.65, 0, 0.35, 1)` (the axis's own glide). Instant on keyboard focus; none under reduced motion.
- Touch: the first tap brings a site up, the second opens it. Phones get a scrolling list, each row with its own screenshot.
- Tone: paper.
- Rejected: **Strips** (all five as full-height panels, the hovered one opening wide): the closed panels crop the screenshots into slivers. **Isometric** (screens lying on an isometric floor, lifting on hover): the screenshots read at an angle and the floor only works on desktop. **Sheet** (a 3×2 contact sheet): clean, but the least memorable.

## Teaching

`/teaching` shows the student projects from [@a18.uauim](https://www.instagram.com/a18.uauim/) (Atelier 18, the first-year studio at UAUIM Bucharest) on one screen. The projects and their pictures are in `app/teaching/projects.js` and `app/teaching/shots/`. Each project is one post: its shortcode, title, students, exercise, academic year and posting date. The pictures are self-hosted because Instagram's image links expire.

The wall holds every post made from 2019 to 2022: 186 posts, imported on 2026-11-15. The account only started on 2021-11-07, so they all belong to the 2021–2022 academic year. They include the "E4 / modular space" posts from autumn 2022, which are that cohort's work posted late. Work from 2019–2021 was never on Instagram. Of the 186 captions, 51 name their students; the rest are the studio's series (the space typologies, the reference buildings, details, space studies), and the title block shows a dash for the student.

To refresh the posts (Instagram only lists a profile's older posts to someone logged in):

1. `npm i --no-save playwright-core sharp`, then `node scripts/collect-a18.mjs`. It opens Chrome with a temporary profile and waits for you to log in (any account). Then it scrolls @a18.uauim to the end, keeping every post the page loads (sponsored posts from other accounts are skipped). It saves `~/Downloads/a18-posts.json` and deletes the temporary profile.
2. Within a few days (the picture links in the file expire), run `node scripts/import-a18.mjs ~/Downloads/a18-posts.json`. It keeps the posts made from 2019 to 2022 (`--from` / `--to` change that) and saves each picture as a 640px WebP in `app/teaching/shots/` (about 4 MB in all). It rewrites `app/teaching/projects.js` from the captions, which come in a few shapes: "E4 / modular space" then "project and drawings by …", or a building's name then "student: …", or "Hypostyle space study, Name". At the end it lists the posts whose caption named no year (dated by posting day) or no students.

The layout was decided on 2026-11-15 by comparing three directions side by side in a throwaway prototype (stand-in data, 40 to 201 projects):

- Direction: **Wall**, the crit wall. Every project is pinned at one size in one field, oldest first, and the tile size is the largest square that fits all of them between the header and the axis. However many there are, they share one screen: the joints are 3px, closing to 1px once tiles drop below 18px. At 186 projects, tiles are 63px on a 1440×900 screen and 29px on a phone. The wall is centered in the space between the header and the axis, with no labels beside it. Academic years are runs, not boxes: a 2px stepped line in the joints marks where one year ends (none today, since every post is 2021–2022).
- Hover, focus or first tap: the project comes up as a drawing's title block (taken from the Schedule direction). The picture is on top, and under it, cells with a small label in the corner: project, students, exercise and year, sheet number and posting date. It sits beside the tile, 260–340px wide (at most two thirds of a phone). The tile wears the needle's orange; keyboard focus is a neutral ring. A click (or second tap) opens the post.
- Axis: the era was first drawn as a dimension line from 2019 to 2022 (the Wall's pairing in the prototype), with the project that is up as an orange dot on that line at its posting date. Since 2026-11-15 it is a single year, 2019, so the dot no longer shows; the page still reports it (`markYear`), in case the era becomes a range again.
- Entrance: Museum of Motion's **Unveil** (johnpolacek/museum-of-motion, `imageReveal`). Each tile's frame wipes open from the bottom (`clip-path`, 1s, `power3.inOut`) while its picture settles from 1.15× (1.2s, `power2.out`). The tiles are staggered across the grid from the top left (oldest first) over at most 0.9s. The year names rise in on the site's signature curve; the lines between years draw in last. It plays once, after the images decode (up to 1.5s), and after a trip's intro starts (never under the cover). None under reduced motion.
- Tone: ink.
- Rejected: **Schedule** (a table of academic years × exercises at one tile size, with the title block beside it): the clearest structure, but the smallest tiles, and the title block took a third of the width. Its title block was kept for the hover. **Elevation** (each month a bay, projects stacked from a ground line into a skyline, with level marks and summer break lines): the most original, but mostly empty sky, it needs real posting dates, and phones have to scroll sideways. On the axis, **bays** (each teaching year as a hatched bar, October to July) and **calipers** (the needle opening into two jaws) were the alternatives to the dimension line.

## PingPong+6

`/ping-pong-6` (2020 on the axis) is PingPong+6, a hexagonal ping-pong table for two to six players by [punctoranj](https://punctoranj.ro/project/ping-pong-6), playing itself in 3D. The model is `public/pingpong/ping-pong-6.glb`: six 1 cm triangles, six 15 cm nets, the center post and the steel frame, in meters, with the surface at 0.77 m.

- Gameplay (`app/ping-pong-6/game.js`, no three.js): the seven ways to play from the project's diagram, in its order: two to six players with one ball, then four players with two balls and six with three. Each mode has the diagram's seats and servers. With several balls, each ball keeps to a lane between two opposite players. A shot is ballistic. It is aimed at a point on the receiver's edge, and it bounces once inside their triangle, clearing every net and the post on the way (a slower shot is a higher lob). The receiver meets it 0–45 cm past their edge, 10–38 cm above the table. Shots cross at about 4–6 m/s. The game avoids shots that cannot bounce cleanly in the receiver's triangle, such as one from a corner to the next player along.
- Paddles: a blade a third larger than a real one, so it reads. Each paddle waits beside its edge, facing the nearest ball. When a ball is coming, it winds up, swings through the contact point (low to high, the face closing), and follows through. At contact, the blade faces the direction of the change in the ball's velocity, so the angle matches the shot.
- Colors (`app/ping-pong-6/variants.js`), picked from the projects' drawings and photos. **PP+6** (Romanian Design Week): three turquoises, opposite triangles alike; orange nets and post; white edge lines; blue paddles. **× ASAP**: yellow and black triangles alternating. Each net takes the color of the triangle it faces, as the built trays did. The paddles are black with yellow handles. Switching flips the six triangles over one after another: each rises 80 cm, turns about its altitude, and drops back with the other color up. The white lines are on the PP+6 side only.
- Camera: an orthographic axonometric. Plan is the diagram's view, with a cap on each net so the net lines show from above. Drag turns the table; there is no zoom. The table is framed in the space the header and dock leave free.
- Tour: every 12 s of play the next mode comes up; picking a mode jumps the tour there and it carries on. Pause stops the game and the tour. Sound is off until turned on; it is synthesized (`app/ping-pong-6/sound.js`), with no audio files.
- Entrance: the table assembles from its exploded axonometric. The frame rises, the triangles drop in around the hexagon, then the nets, then the paddles serve. It plays after a trip's intro (`whenArrived`); the travel waits for the canvas's first frames (`ready: "signal"`). Under reduced motion there is no entrance and no flip animation, and the game starts paused.
- Tone: paper.

## PUNCTORANJ

`/punctoranj` (2021 on the axis) shows the architecture studio's website, [punctoranj.ro](https://www.punctoranj.ro/), live in an iframe (`app/punctoranj/`). punctoranj.ro sends no `X-Frame-Options` or CSP, so it can be framed. The iframe is sandboxed so the site can't navigate the portfolio away; its own links that open new tabs still work.

- Sheet: the frame and a title block read as one drawing sheet, in the same title-block cells as `/teaching`'s project card. On desktop the title block is a strip down the right edge. Below 1024px it is a band under the frame. It holds the studio's name, a note saying what the frame is, a link to the site, the year, the scale and the copyright.
- Scale: frames 600px and wider lay the site out 1280px wide (`DESKTOP_W`) and scale it down to fit, so it reads as on a laptop. Narrower frames (phones) show the site's own phone layout at full size. The title block's Scale cell shows the live ratio, written like a drawing's scale (1 : 1.2 at 1440×900).
- Loading: the frame shows the site's own paper and a small orange dot until the iframe loads, then the site fades in. The travel waits only for the page's first frames (`ready: "paint"`), not for the site.
- Tone: ink.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
