// Bundles the booth's AudioWorklet processors (app/dj-ing/engine/<name>.worklet.ts) into
// public/dj/worklets/<name>.js, one self-contained file each: a worklet module can't load the page's
// webpack chunks. Runs before `next dev` and `next build` (predev/prebuild); `--watch` rebuilds on change.
import * as esbuild from "esbuild";
import { readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const source = path.join(root, "app/dj-ing/engine");
const entryPoints = Object.fromEntries(
  readdirSync(source)
    .filter((file) => file.endsWith(".worklet.ts"))
    .map((file) => [file.replace(/\.worklet\.ts$/, ""), path.join(source, file)]),
);

const watch = process.argv.includes("--watch");
const options = {
  entryPoints,
  outdir: path.join(root, "public/dj/worklets"),
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: !watch,
  sourcemap: watch ? "inline" : false,
  logLevel: "info",
};

if (watch) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
