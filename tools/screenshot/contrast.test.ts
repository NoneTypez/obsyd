import { describe, expect, it } from "vitest";
import { contrastRatio, judgeText, needOf, type TextSample } from "./contrast.ts";
import type { Rgba } from "./png.ts";

function solid(width: number, height: number, rgb: [number, number, number]): Rgba {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...rgb, 255], i * 4);
  return { width, height, data };
}

function sample(
  color: [number, number, number, number],
  over: Partial<TextSample> = {},
): TextSample {
  return {
    text: "Wallets",
    color,
    size: 13,
    weight: 400,
    rects: [{ left: 2, top: 2, right: 8, bottom: 6 }],
    ...over,
  };
}

describe("contrast (Z02, WCAG 2.2 relative luminance)", () => {
  it("is 21 between black and white and 1 between equal colours", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([35, 39, 45], [35, 39, 45])).toBe(1);
  });

  it("gives the ratios of the tokens: secondary text on a card passes, disabled text does not", () => {
    expect(contrastRatio([0x98, 0xa1, 0xab], [0x23, 0x27, 0x2d])).toBeCloseTo(5.73, 2);
    expect(contrastRatio([0x6a, 0x73, 0x7e], [0x23, 0x27, 0x2d])).toBeCloseTo(3.12, 2);
  });

  it("asks 4.5 of body text and 3 of large text (24 px, or 18.66 px bold)", () => {
    expect(needOf(13, 400)).toBe(4.5);
    expect(needOf(23.9, 700)).toBe(3);
    expect(needOf(18, 700)).toBe(4.5);
    expect(needOf(24, 400)).toBe(3);
  });

  it("measures text against the pixels under it", () => {
    const card = solid(10, 10, [0x23, 0x27, 0x2d]);
    const judged = judgeText(sample([0x98, 0xa1, 0xab, 1]), card);
    expect(judged.ratio).toBeCloseTo(5.73, 2);
    expect(judged.need).toBe(4.5);
    expect(judged.background).toEqual([0x23, 0x27, 0x2d]);
  });

  it("lays a translucent text colour over the background first", () => {
    const black = solid(10, 10, [0, 0, 0]);
    // White at half alpha over black is mid grey: about 5.3, not 21.
    expect(judgeText(sample([255, 255, 255, 0.5]), black).ratio).toBeCloseTo(5.28, 1);
  });

  it("takes the worst pixels under the text but forgives a few strays", () => {
    const image = solid(20, 10, [0, 0, 0]);
    // A light band under the right half of the text: the text is grey, so that half fails.
    for (let y = 0; y < 10; y++)
      for (let x = 10; x < 20; x++) image.data.set([150, 150, 150, 255], (y * 20 + x) * 4);
    const wide = judgeText(
      sample([200, 200, 200, 1], { rects: [{ left: 0, top: 0, right: 20, bottom: 10 }] }),
      image,
    );
    expect(wide.ratio).toBeLessThan(2);
    // One stray light pixel among a hundred does not decide.
    const stray = solid(10, 10, [0, 0, 0]);
    stray.data.set([150, 150, 150, 255], 0);
    const one = judgeText(
      sample([200, 200, 200, 1], { rects: [{ left: 0, top: 0, right: 10, bottom: 10 }] }),
      stray,
    );
    expect(one.ratio).toBeGreaterThan(10);
  });

  it("leaves out the top and bottom fifth of a line, where a pill's edge or a row's rule runs", () => {
    const card = solid(10, 10, [0x23, 0x27, 0x2d]);
    // A light rule along the bottom row of the line's box.
    for (let x = 0; x < 10; x++) card.data.set([0x98, 0xa1, 0xab, 255], (9 * 10 + x) * 4);
    const line = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(judgeText(sample([0x98, 0xa1, 0xab, 1], { rects: [line] }), card).ratio).toBeCloseTo(
      5.73,
      2,
    );
  });

  it("clips the rectangles to the image and gives no ratio for text outside it", () => {
    const card = solid(10, 10, [0x23, 0x27, 0x2d]);
    const outside = judgeText(
      sample([255, 255, 255, 1], { rects: [{ left: 20, top: 20, right: 30, bottom: 30 }] }),
      card,
    );
    expect(outside.ratio).toBeNull();
    const half = judgeText(
      sample([255, 255, 255, 1], { rects: [{ left: 5, top: 0, right: 30, bottom: 12 }] }),
      card,
    );
    expect(half.ratio).toBeGreaterThan(10);
  });
});
