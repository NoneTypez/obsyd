// Resolves the token colours used by the brand marks (var(--brand-...)) into literal values for the standalone SVG files.
import fs from "node:fs";
import path from "node:path";
const tokens = fs.readFileSync(path.resolve(import.meta.dirname, "../../prototype/tokens.css"), "utf8");
export const token = (name) => { const m = new RegExp("(^|[\\s;{])" + name.replace(/[-]/g, "\\-") + ":\\s*([^;]+);").exec(tokens); if (!m) throw new Error("token not found: " + name); return m[2].trim(); };
export const resolve = (svg) => svg.replace(/style="stop-color:var\((--[\w-]+)\)"/g, (_, n) => 'stop-color="' + token(n) + '"').replace(/(stroke|fill)="var\((--[\w-]+)\)"/g, (_, a, n) => a + '="' + token(n) + '"');
