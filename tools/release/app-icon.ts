// `pnpm release:icon` writes the application icons from the brand symbol (prototype/assets/brand/obsyd-symbol.svg).
// macOS: Apple's grid (macOS 11 and later): a 1024 canvas, a tile of 824 with 100 of transparent margin, a
// tile with the template's corner radius and a soft shadow, so OBSYD stands in the Dock at the size of every other
// app. Windows: the same tile over the whole canvas, as Windows icons have no margin. Chrome draws both;
// `tauri icon` turns them into icon.icns, the PNG sizes and icon.ico.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { ROOT } from "./release.ts";

const ICONS = join(ROOT, "apps", "desktop", "src-tauri", "icons");
const SOURCE = join(ICONS, "source");
const SYMBOL = join(ROOT, "prototype", "assets", "brand", "obsyd-symbol.svg");

/** The corner of Apple's tile: 185.4 of 824 (22.5 %), the radius of the macOS icon template. */
export const CORNER = 185.4 / 824;

/** The inner content of an SVG file: its root element left out, so it nests under our own viewBox. */
export function svgBody(svg: string): string {
  const open = svg.indexOf(">", svg.indexOf("<svg")) + 1;
  return svg.slice(open, svg.lastIndexOf("</svg>")).replace(/<title>[^<]*<\/title>/, "");
}

/** The icon on a 1024 canvas: the tile at `inset` with side `size`, the symbol at 54 % of the tile's height. */
export function iconSvg(inset: number, size: number, shadow: boolean): string {
  const symbol = svgBody(readFileSync(SYMBOL, "utf8"));
  const height = size * 0.54;
  const width = (height * 760) / 780;
  const radius = (size * CORNER).toFixed(1);
  const tile = `<rect x="${inset}" y="${inset}" width="${size}" height="${size}" rx="${radius}"`;
  const filter = shadow ? ' filter="url(#shadow)"' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
<linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23272e"/><stop offset="1" stop-color="#17191e"/></linearGradient>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.35"/></filter>
</defs>
${tile} fill="url(#tile)"${filter}/>
${tile} fill="none" stroke="#ffffff" stroke-opacity="0.07" stroke-width="2"/>
<svg x="${(1024 - width) / 2}" y="${(1024 - height) / 2}" width="${width}" height="${height}" viewBox="140 50 760 780">${symbol}</svg>
</svg>`;
}

async function render(svg: string, file: string): Promise<void> {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${svg}</body></html>`,
    );
    await page.screenshot({
      path: file,
      omitBackground: true,
      clip: { x: 0, y: 0, width: 1024, height: 1024 },
    });
  } finally {
    await browser.close();
  }
}

function tauriIcon(source: string): string {
  const out = mkdtempSync(join(tmpdir(), "obsyd-icon-"));
  execFileSync("pnpm", ["tauri", "icon", source, "--output", out], { cwd: ROOT, stdio: "ignore" });
  return out;
}

async function main(): Promise<void> {
  mkdirSync(SOURCE, { recursive: true });
  const mac = join(SOURCE, "icon-macos.png");
  const windows = join(SOURCE, "icon-windows.png");
  await render(iconSvg(100, 824, true), mac);
  await render(iconSvg(0, 1024, false), windows);
  const macSet = tauriIcon(mac);
  const winSet = tauriIcon(windows);
  for (const name of ["icon.icns", "icon.png", "32x32.png", "128x128.png", "128x128@2x.png"]) {
    copyFileSync(join(macSet, name), join(ICONS, name));
  }
  copyFileSync(join(winSet, "icon.ico"), join(ICONS, "icon.ico"));
  rmSync(macSet, { recursive: true, force: true });
  rmSync(winSet, { recursive: true, force: true });
  console.log("icons written to apps/desktop/src-tauri/icons");
}

await main();
