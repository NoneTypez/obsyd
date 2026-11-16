import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../../prototype");
export const INDEX = pathToFileURL(path.join(ROOT, "index.html")).href;

export async function launch() {
  return chromium.launch({ channel: "chrome", headless: true });
}

export function parseArgs(argv) {
  const a = { lang: "both", size: "1440x900", filter: "", out: "" };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) a[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  a.langs = a.lang === "both" ? ["en", "ru"] : [a.lang];
  const [w, h] = a.size.split("x").map(Number);
  a.w = w; a.h = h;
  return a;
}

export async function loadRegistry(browser) {
  const page = await browser.newPage();
  await page.goto(INDEX + "?screen=index&freeze");
  const reg = await page.evaluate(() => window.OBSYD.registry);
  await page.close();
  return reg;
}

export function urlFor(e, lang) {
  let q = `?screen=${e.screen}&state=${e.state}`;
  if (e.overlay) q += `&overlay=${e.overlay}`;
  if (e.net) q += `&net=${e.net}`;
  if (e.target) q += `&target=${e.target}`;
  if (e.tab) q += `&tab=${e.tab}`;
  if (e.group) q += `&group=${e.group}`;
  if (e.ex) q += `&ex=${e.ex}`;
  if (e.owner) q += `&owner=${e.owner}`;
  if (e.step) q += `&step=${e.step}`;
  if (e.sort) q += `&sort=${e.sort}`;
  if (e.by) q += `&by=${e.by}`;
  if (e.run) q += `&run=${e.run}`;
  for (const k of ["sel", "src", "dir", "tok", "amt", "seed", "sub", "acc"]) if (e[k]) q += `&${k}=${encodeURIComponent(e[k])}`;
  return INDEX + q + `&lang=${lang}&freeze`;
}

export async function open(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true);
  await page.evaluate(() => document.fonts.ready);
}
