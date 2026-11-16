// Brand marks: the files match the builder, are vector only, and keep a transparent background.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { resolve } from "./brandlib.mjs";
const require = createRequire(import.meta.url), B = require("../../prototype/brand.js");
require("../../prototype/brand-wild.js");
require("../../prototype/brand-ref.js");
const dir = path.resolve(import.meta.dirname, "../../prototype/assets/brand");
const ok = (m) => console.log("ok  " + m);
const files = Object.fromEntries(Object.entries(B.files()).map(([k, v]) => [k, resolve(v)]));
assert.equal(Object.keys(files).length, 48, "6 symbols and 6 wordmarks (calm, wild and reference directions), each with three mono files (currentColor, on dark, on light)");
for (const [name, svg] of Object.entries(files)) {
  assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), svg + "\n", name + " matches the builder (run node brand.mjs)");
  assert.ok(!/<image|data:|<text|<foreignObject|font-family/i.test(svg), name + " is pure vector: no raster, no base64, no text, no font");
  assert.ok(!/var\(/.test(svg), name + " is standalone: no token references left");
  assert.ok(!/<rect/.test(svg.replace(/<mask[\s\S]*?<\/mask>/g, "")), name + " has no background rectangle (a rect exists only inside a mask)");
  assert.ok(/viewBox="-?\d+(\.\d+)? -?\d+(\.\d+)? \d+(\.\d+)? \d+(\.\d+)?"/.test(svg), name + " has a viewBox");
  assert.ok(/aria-label="OBSYD"/.test(svg), name + " has an accessible name");
}
ok("files: vector only, transparent, named");
assert.ok(/stroke="#d8dde5"/.test(files["obsyd-symbol-a-mono-on-dark.svg"]) && /stroke="#1b1e24"/.test(files["obsyd-symbol-a-mono-on-light.svg"]), "the ink files carry the brand ink for a dark and for a light ground");
for (const v of B.symbolIds) { assert.ok(/currentColor/.test(files["obsyd-symbol-" + v + "-mono.svg"]) && !/stop-color|linearGradient/i.test(files["obsyd-symbol-" + v + "-mono.svg"]), "symbol " + v + " mono is painted with currentColor only"); }
for (const v of B.wordmarkIds) { assert.ok(/currentColor/.test(files["obsyd-wordmark-" + v + "-mono.svg"]) && !/stop-color|linearGradient/i.test(files["obsyd-wordmark-" + v + "-mono.svg"]), "wordmark " + v + " mono is painted with currentColor only"); }
ok("mono versions use currentColor");
// the wordmark has five letter paths on one grid
for (const v of B.wordmarkIds) { assert.equal((files["obsyd-wordmark-" + v + ".svg"].match(/<path /g) || []).length, 5, "wordmark " + v + " has five letter paths"); }
ok("wordmark: five letters");
// the same call twice gives different ids inline (several marks on one page never share a gradient)
assert.notEqual(B.symbol("a"), B.symbol("a"), "inline symbols get unique ids");
ok("inline ids are unique");
console.log("brand tests passed");
