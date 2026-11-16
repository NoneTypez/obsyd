// Brand marks (Hex and Metal): the files match the builder, are vector only, keep a transparent background and the app palette.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { resolve } from "./brandlib.mjs";
const B = createRequire(import.meta.url)("../../prototype/brand.js");
const dir = path.resolve(import.meta.dirname, "../../prototype/assets/brand");
const ok = (m) => console.log("ok  " + m);
const files = Object.fromEntries(Object.entries(B.files()).map(([k, v]) => [k, resolve(v)]));
assert.equal(Object.keys(files).length, 12, "the symbol and two wordmarks, each with a steel file and three mono files (currentColor, on dark, on light)");
assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".svg")).sort(), Object.keys(files).sort(), "the folder holds exactly these files (nothing left from the removed directions)");
for (const [name, svg] of Object.entries(files)) {
  assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), svg + "\n", name + " matches the builder (run node brand.mjs)");
  assert.ok(!/<image|data:|<text|<foreignObject|font-family/i.test(svg), name + " is pure vector: no raster, no base64, no text, no font");
  assert.ok(!/var\(/.test(svg), name + " is standalone: no token references left");
  assert.ok(!/<rect/.test(svg), name + " has no background rectangle");
  assert.ok(/viewBox="-?\d+(\.\d+)? -?\d+(\.\d+)? \d+(\.\d+)? \d+(\.\d+)?"/.test(svg), name + " has a viewBox");
  assert.ok(/aria-label="OBSYD"/.test(svg), name + " has an accessible name");
}
ok("files: vector only, transparent, named");
assert.ok(/stroke="#dfe3e8"/.test(files["obsyd-wordmark-thin-mono-on-dark.svg"]) && /stroke="#1c1f24"/.test(files["obsyd-wordmark-thin-mono-on-light.svg"]), "the ink files carry the app text colour for a dark and the ground colour for a light surface");
assert.ok(/fill="#dfe3e8"/.test(files["obsyd-symbol-mono-on-dark.svg"]) && /fill="#1c1f24"/.test(files["obsyd-symbol-mono-on-light.svg"]), "the symbol ink files carry the same inks");
for (const name of ["obsyd-symbol-mono.svg", "obsyd-wordmark-thin-mono.svg", "obsyd-wordmark-bold-mono.svg"]) { assert.ok(/currentColor/.test(files[name]) && !/stop-color|linearGradient/i.test(files[name]), name + " is painted with currentColor only"); }
ok("mono versions");
const steel = files["obsyd-symbol.svg"];
assert.ok(/stop-color="#dfe3e8"/.test(steel) && /stop-color="#98a1ab"/.test(steel) && /stop-color="#7ea3ea"/.test(steel), "the symbol gradient uses the app palette (text, secondary text, blue ink)");
ok("palette");
// five letters on a flat grid: the plain wordmark has five path groups, the steel one repeats them for the edge line
for (const v of B.wordmarkIds) { assert.equal((files["obsyd-wordmark-" + v + "-mono.svg"].match(/<path /g) || []).length, 5, "wordmark " + v + " has five letter paths"); }
ok("wordmark: five letters");
assert.notEqual(B.symbol(), B.symbol(), "inline symbols get unique ids");
ok("inline ids are unique");
console.log("brand tests passed");
