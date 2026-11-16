// Writes the brand SVG files (prototype/assets/brand) from the one source of geometry, prototype/brand.js.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { resolve } from "./brandlib.mjs";
const require = createRequire(import.meta.url), B = require("../../prototype/brand.js");
require("../../prototype/brand-wild.js");
require("../../prototype/brand-ref.js");
const dir = path.resolve(import.meta.dirname, "../../prototype/assets/brand");
fs.mkdirSync(dir, { recursive: true });
const files = B.files();
for (const [name, svg] of Object.entries(files)) { fs.writeFileSync(path.join(dir, name), resolve(svg) + "\n"); }
console.log(Object.keys(files).length + " files -> " + dir);
