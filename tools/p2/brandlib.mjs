// Resolves the token colours used by the brand marks (var(--brand-...)) into literal values for the standalone SVG files.
import fs from "node:fs";
import path from "node:path";
const tokens = fs.readFileSync(path.resolve(import.meta.dirname, "../../prototype/tokens.css"), "utf8");
export const token = (name) => { const m = new RegExp("(^|[\\s;{])" + name.replace(/[-]/g, "\\-") + ":\\s*([^;]+);").exec(tokens); if (!m) throw new Error("token not found: " + name); const v = m[2].trim(), c = /^var\((--[\w-]+)\)$/.exec(v); return c ? token(c[1]) : v; };
const PAINT = ["fill", "stroke", "stop-color"];
export const resolve = (svg) => svg
  /* a style that only paints becomes attributes; anything else stays a style */
  .replace(/ style="([^"]*)"/g, (all, css) => {
    const attrs = [], keep = [];
    css.split(";").filter(Boolean).forEach((decl) => { const [k, v] = decl.split(":"); const m = /^var\((--[\w-]+)\)$/.exec((v || "").trim()); if (m && PAINT.includes(k.trim())) attrs.push(" " + k.trim() + '="' + token(m[1]) + '"'); else keep.push(decl); });
    return attrs.join("") + (keep.length ? ' style="' + keep.join(";") + '"' : "");
  })
  .replace(/(stroke|fill)="var\((--[\w-]+)\)"/g, (_, a, n) => a + '="' + token(n) + '"');
