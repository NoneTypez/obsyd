import { describe, expect, it } from "vitest";
import { diffImages } from "./diff.ts";
import type { Rgba } from "./png.ts";

function solid(width: number, height: number, rgb: [number, number, number]): Rgba {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
  return { width, height, data };
}

function paint(image: Rgba, x: number, y: number, rgb: [number, number, number]): void {
  image.data.set([...rgb, 255], (y * image.width + x) * 4);
}

describe("diffImages", () => {
  it("finds nothing in equal images", () => {
    expect(diffImages(solid(4, 3, [10, 20, 30]), solid(4, 3, [10, 20, 30]))).toEqual({
      pixels: 0,
      percent: 0,
      box: null,
    });
  });

  it("counts pixels past the threshold and boxes them", () => {
    const now = solid(10, 10, [100, 100, 100]);
    paint(now, 2, 3, [125, 100, 100]);
    paint(now, 7, 8, [100, 60, 100]);
    paint(now, 5, 5, [124, 100, 100]); // 24 per channel is still the same (the threshold of A01–A03)
    expect(diffImages(solid(10, 10, [100, 100, 100]), now)).toEqual({
      pixels: 2,
      percent: 2,
      box: { left: 2, top: 3, right: 7, bottom: 8 },
    });
  });

  it("forgives a one-pixel shift of anti-aliasing with `shift`, but not a missing mark", () => {
    const line = (x0: number) => {
      const image = solid(12, 6, [0, 0, 0]);
      for (let y = 1; y < 5; y++) paint(image, x0, y, [200, 200, 200]);
      return image;
    };
    expect(diffImages(line(5), line(6)).pixels).toBe(8);
    expect(diffImages(line(5), line(6), { shift: 1 }).pixels).toBe(0);
    expect(diffImages(line(5), line(8), { shift: 1 }).pixels).toBe(8);
    expect(diffImages(line(5), solid(12, 6, [0, 0, 0]), { shift: 1 }).pixels).toBe(4);
  });

  it("calls images of other sizes different whole", () => {
    expect(diffImages(solid(4, 4, [0, 0, 0]), solid(4, 5, [0, 0, 0]))).toEqual({
      pixels: 20,
      percent: 100,
      box: { left: 0, top: 0, right: 3, bottom: 4 },
    });
  });
});
