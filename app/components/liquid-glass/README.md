# liquid-glass

Two parts of LiquidGlass (https://liquidglass.onemorethink.dev, source
https://github.com/bilalgursen/liquid-glass, MIT, see LICENSE), used on the homepage's phone screens:

- **Slide to Confirm** (`GlassSlideToConfirm`): the lock screen's slide (app/components/home/Unlock.jsx).
  Its shadcn registry block, https://liquidglass.onemorethink.dev/r/slide-to-confirm.json, is the four
  files dom-snapshot, engine, glass-layer and glass-slide-to-confirm.
- **Button** (`GlassButton`, glass-button.jsx): the phone's three keys under the axis
  (app/components/home/Axis.jsx). It is the full registry's
  (https://liquidglass.onemorethink.dev/r/liquid-glass.json) and stands on the same glass-layer and engine.

All were converted from TypeScript because this project is plain JS:

- inline type annotations were stripped with sucrase (`--transforms typescript --disable-es-transforms`;
  JSX kept as is);
- each top-level `type` / `interface` is kept as a `//` comment where it stood, so the prop docs
  (`GlassSlideToConfirmProps`, `GlassButtonProps`) are still there to read.

engine.js is the same in every block. dom-snapshot.js is the Sweep block's
(https://liquidglass.onemorethink.dev/r/sweep.json), which is newer than the slide's (it draws each side
of a border on its own). The Sweep itself, a ring of colour the slide once ended in, was tried and
replaced by a ripple in the homepage's own field (app/components/home/opening.js); its files are gone.

Changed for this project (each change is marked in its file):

- glass-slide-to-confirm.jsx, so the track bends more around the held thumb:
  - `BULGE` 0.043 → 0.11 and `BULGE_REACH` 1.35 → 1.6: a taller, wider bell;
  - the track's box has 16px of room for it (`-inset-y-4`, `BED_REST`) where upstream has 8px (`REST`);
  - the neck between the fill and the thumb pinches in from the swollen edge, not the edge at rest, so
    the deeper bell leaves no notch where they meet.
- glass-slide-to-confirm.jsx: a `centerLabel` prop (added) centres the label, and its copy on the fill,
  on the whole track instead of on the part after the thumb.
- glass-button.jsx: upstream's button is UI SDK's (`@ui-sdk/react`, beta), which this project doesn't
  install. A plain `<button>` stands in, so a Promise returned from `onClick` no longer keeps the button
  pending, and `focusableWhenDisabled` is gone.
- glass-button.jsx: a `live` prop (added) is passed on to its GlassLayer, so clear glass can bend
  something animated behind it (the homepage's dither field).

What the page behind the glass needs: clear glass takes pictures of the page between its frames, so a WebGL canvas in it has to keep its last frame (`preserveDrawingBuffer`; the homepage's
field does on touch screens, `readable` in app/components/home/core.js). And the pictures leave out
everything inside an element whose own box is outside the part pictured: move an element with a
transform on itself, not on a child that leaves its box.

It is styled with Tailwind 3.4 classes. Its dark look comes from `dark:` classes, which apply under a
`.dark` class (`darkMode: "selector"` in tailwind.config.js). `GlassStyles` is written for React 19's
`<style precedence>`; under React 18 it renders as a plain `<style>`, which works the same.

To update: download the registry JSONs again, write each `files[].content` to its `target` name, convert
them the same way, and make the changes above again.
