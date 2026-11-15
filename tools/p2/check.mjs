// Checks every registry entry in EN and RU at 1440x900 and 1200x800. Usage: node check.mjs [--filter text]
import { launch, parseArgs, loadRegistry, urlFor, open, ROOT } from "./lib.mjs";
import fs from "node:fs";
import path from "node:path";

const args = parseArgs(process.argv.slice(2));
const problems = [];
const bad = (where, msg) => problems.push(`${where}: ${msg}`);

/* 1. static: literals outside tokens.css, strings parity */
const files = fs.readdirSync(ROOT, { recursive: true }).map(String).filter((f) => /\.(css|js|html)$/.test(f) && !f.startsWith("fonts"));
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), "utf8");
  if (f.endsWith(".css") && f !== "tokens.css" && f !== "fonts.css") {
    src.split("\n").forEach((line, i) => {
      if (/#[0-9a-fA-F]{3,8}\b/.test(line)) bad(`${f}:${i + 1}`, "hex color outside tokens.css");
      if (/\brgba?\(/.test(line)) bad(`${f}:${i + 1}`, "rgb() outside tokens.css");
      if (/(^|[^\w-])-?\d*\.?\d+(px|rem|em)\b/.test(line.replace(/var\([^)]*\)/g, "")) ) bad(`${f}:${i + 1}`, "size literal outside tokens.css: " + line.trim());
    });
  }
  if (f.endsWith(".js") && f !== "strings.js") {
    src.split("\n").forEach((line, i) => {
      if (/#[0-9a-fA-F]{6}\b/.test(line)) bad(`${f}:${i + 1}`, "hex color in js");
      if (/\d+px/.test(line)) bad(`${f}:${i + 1}`, "px literal in js");
    });
  }
}
const sandbox = {};
new Function("window", fs.readFileSync(path.join(ROOT, "strings.js"), "utf8"))(sandbox);
const S = sandbox.STRINGS, en = Object.keys(S.en), ru = Object.keys(S.ru);
const PL = /\.(one|few|many|other)$/;
const base = (keys) => new Set(keys.map((k) => k.replace(PL, "")));
const bEn = base(en), bRu = base(ru);
[...bEn].filter((k) => !bRu.has(k)).forEach((k) => bad("strings", `missing in RU: ${k}`));
[...bRu].filter((k) => !bEn.has(k)).forEach((k) => bad("strings", `missing in EN: ${k}`));
const need = { en: ["one", "other"], ru: ["one", "few", "many", "other"] };
for (const lang of ["en", "ru"]) {
  const keys = Object.keys(S[lang]);
  for (const b of new Set(keys.filter((k) => PL.test(k)).map((k) => k.replace(PL, "")))) {
    need[lang].filter((c) => !(`${b}.${c}` in S[lang])).forEach((c) => bad("strings", `plural ${b}.${c} missing in ${lang}`));
  }
}

/* 2. runtime */
const browser = await launch();
const reg = (await loadRegistry(browser)).filter((e) => !args.filter || e.name.includes(args.filter) || String(e.module) === String(args.filter));
let count = 0;
for (const [w, h] of [[1440, 900], [1200, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push("pageerror " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push("console " + m.text()); });
  for (const e of reg) for (const lang of ["en", "ru"]) {
    const where = `${e.name} ${lang} ${w}x${h}`;
    errs.length = 0;
    await open(page, urlFor(e, lang));
    count++;
    errs.forEach((m) => bad(where, m));
    const r = await page.evaluate(() => {
      const out = { scrollDoc: document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1, missing: document.body.innerText.includes("⟦"), overflow: [], small: [], targets: [], clipped: [] };
      /* a table cell whose content runs past its own box collides with the next cell */
      document.querySelectorAll("#app td, #app th").forEach((c) => {
        const cs = getComputedStyle(c);
        if (c.scrollWidth > c.clientWidth + 1 && (cs.overflowX === "visible" || (cs.overflowX === "hidden" && !c.querySelector(".ellipsis, [class*=ellipsis]") && cs.textOverflow !== "ellipsis")) && c.getBoundingClientRect().width) out.clipped.push("cell content runs into the next cell or is cut: " + c.textContent.trim().slice(0, 30) + " (" + (c.scrollWidth - c.clientWidth) + "px)");
      });
      /* content cut off sideways by a container with overflow-x other than visible (the document-level check cannot see it) */
      const nameOf = (el) => (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).join(".") : el.tagName);
      document.querySelectorAll("#app *").forEach((el) => {
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height || b.right < 0) return;
        const own = getComputedStyle(el);
        if (own.visibility === "hidden" || own.position === "fixed" || +own.opacity === 0) return;
        for (let a = el.parentElement; a && a.id !== "app"; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.position === "fixed") return;
          if (cs.overflowX !== "visible") {
            const ab = a.getBoundingClientRect();
            if (+cs.opacity === 0 || cs.visibility === "hidden") return;
            if (b.right > ab.right + 1.5 && b.left < ab.right) out.clipped.push(nameOf(el) + " cut by " + nameOf(a) + " (" + Math.round(b.right - ab.right) + "px): " + el.textContent.trim().slice(0, 30));
            return;
          }
        }
      });
      document.querySelectorAll("body *").forEach((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") return;
        const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (ownText && parseFloat(cs.fontSize) < 11) out.small.push(el.className || el.tagName);
        if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX === "visible" && ownText && cs.textOverflow !== "ellipsis") out.overflow.push((el.className || el.tagName) + ": " + el.textContent.trim().slice(0, 40));
        if (/^(BUTTON|INPUT)$/.test(el.tagName) && el.type !== "checkbox" && el.type !== "radio") {
          const b = el.getBoundingClientRect();
          if (b.width && (b.height < 32 || b.width < 32)) out.targets.push((el.className || el.tagName) + ` ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
      });
      return out;
    });
    if (r.scrollDoc) bad(where, "document scrolls");
    if (r.missing) bad(where, "missing string key rendered");
    [...new Set(r.overflow)].forEach((m) => bad(where, "text overflows: " + m));
    [...new Set(r.clipped)].forEach((m) => bad(where, "content clipped sideways: " + m));
    [...new Set(r.small)].forEach((m) => bad(where, "font below 11px: " + m));
    [...new Set(r.targets)].forEach((m) => bad(where, "target below 32px: " + m));
  }
  await ctx.close();
}
await browser.close();
console.log(`${count} page loads checked`);
if (problems.length) { console.log(problems.length + " problems:\n" + problems.slice(0, Number(process.env.LIMIT || 80)).join("\n")); process.exit(1); }
console.log("all checks passed");
