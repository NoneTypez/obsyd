// Usage: node shoot.mjs [--lang en|ru|both] [--size 1440x900] [--filter text] [--out dir]
import { launch, parseArgs, loadRegistry, urlFor, open } from "./lib.mjs";
import fs from "node:fs";
import path from "node:path";

const a = parseArgs(process.argv.slice(2));
const out = a.out || path.resolve(import.meta.dirname, "../../.impeccable/review/shots");
fs.mkdirSync(out, { recursive: true });
const browser = await launch();
const reg = (await loadRegistry(browser)).filter((e) => !a.filter || e.name.includes(a.filter) || String(e.module) === String(a.filter));
const ctx = await browser.newContext({ viewport: { width: a.w, height: a.h }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
let n = 0;
for (const e of reg) {
  for (const lang of a.langs) {
    await open(page, urlFor(e, lang));
    const file = path.join(out, `${e.name}__${lang}.png`);
    await page.screenshot({ path: file });
    n++;
  }
}
await browser.close();
console.log(`${n} screenshots -> ${out}`);
