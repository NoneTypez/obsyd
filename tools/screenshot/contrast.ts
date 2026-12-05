// Text contrast (Z02): WCAG 2.2 relative luminance of the text colour against the pixels the page drew under it.
import type { Rgba } from "./png.ts";

export type Rgb = [number, number, number];

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One run of text: its colour (alpha already multiplied by the opacity of its ancestors), size and line boxes. */
export interface TextSample {
  text: string;
  color: [number, number, number, number];
  /** Font size in CSS px and weight, for the large-text threshold. */
  size: number;
  weight: number;
  rects: Box[];
}

export interface JudgedText {
  /** The contrast of the text against the worst background under it (5th percentile), null when not on screen. */
  ratio: number | null;
  need: number;
  /** The background pixel of that ratio. */
  background: Rgb | null;
}

/** A few stray pixels (an icon's edge, a caret) under a line do not decide: the 5th percentile does. */
const WORST_SHARE = 0.05;
/** The share of a line's height above and below its glyphs. */
const INK_INSET = 0.2;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** 3:1 for large text (24 px, or 18.66 px from weight 700), 4.5:1 for the rest (WCAG 1.4.3). */
export function needOf(size: number, weight: number): number {
  return size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
}

function over([r, g, b, a]: TextSample["color"], bg: Rgb): Rgb {
  return [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
}

interface Under {
  ratio: number;
  background: Rgb;
}

function pixelsUnder(sample: TextSample, image: Rgba): Under[] {
  const found: Under[] = [];
  for (const rect of sample.rects) {
    // The glyphs sit in the middle of a line's box; its top and bottom fifth hold a pill's edge or a row's
    // rule more often than ink, and those are not the text's background.
    const inset = (rect.bottom - rect.top) * INK_INSET;
    const left = Math.max(0, Math.floor(rect.left));
    const top = Math.max(0, Math.floor(rect.top + inset));
    const right = Math.min(image.width, Math.ceil(rect.right));
    const bottom = Math.min(image.height, Math.ceil(rect.bottom - inset));
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const at = (y * image.width + x) * 4;
        const bg: Rgb = [image.data[at] ?? 0, image.data[at + 1] ?? 0, image.data[at + 2] ?? 0];
        found.push({ ratio: contrastRatio(over(sample.color, bg), bg), background: bg });
      }
  }
  return found;
}

/** Judges a run of text against the background shot (the page with every text made transparent). */
export function judgeText(sample: TextSample, background: Rgba): JudgedText {
  const need = needOf(sample.size, sample.weight);
  const under = pixelsUnder(sample, background).sort((a, b) => a.ratio - b.ratio);
  const worst = under[Math.floor(under.length * WORST_SHARE)];
  if (!worst) return { ratio: null, need, background: null };
  // Rounded down, so 4.496 never reads as 4.5.
  return { ratio: Math.floor(worst.ratio * 100) / 100, need, background: worst.background };
}
