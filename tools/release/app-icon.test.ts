import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodePng, type Rgba } from "../screenshot/png.ts";
import { ROOT } from "./release.ts";

// The macOS app icon follows Apple's grid (macOS 11 and later): on a 1024 canvas the tile is 824 wide with 100 of
// transparent margin, so OBSYD stands in the Dock at the size of every other app. Before, the tile filled the canvas.
const ICONS = join(ROOT, "apps", "desktop", "src-tauri", "icons");

/** The box of the solid pixels (the tile; the shadow is faint and left out). */
function solidBox(image: Rgba): { left: number; right: number; top: number } {
  let left = image.width;
  let right = -1;
  let top = image.height;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if ((image.data[(y * image.width + x) * 4 + 3] ?? 0) < 200) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
    }
  }
  return { left, right, top };
}

describe("app icon on Apple's grid", () => {
  for (const name of ["icon.png", "128x128@2x.png", "128x128.png"]) {
    it(`${name}: a tile of 824/1024 with 100/1024 margins`, () => {
      const image = decodePng(readFileSync(join(ICONS, name)));
      expect(image.width).toBe(image.height);
      const box = solidBox(image);
      const unit = image.width / 1024;
      expect(Math.abs(box.left - 100 * unit)).toBeLessThanOrEqual(6 * unit + 1);
      expect(Math.abs(image.width - 1 - box.right - 100 * unit)).toBeLessThanOrEqual(6 * unit + 1);
      expect(Math.abs(box.top - 100 * unit)).toBeLessThanOrEqual(6 * unit + 1);
    });
  }
});
