import type { Rgba } from "./png.ts";

/** A pixel differs when one of its channels moved by more than this (the threshold of A01–A03, Q40). */
export const CHANNEL_THRESHOLD = 24;

export interface DiffBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Diff {
  pixels: number;
  /** Of the larger image, rounded to two decimals. */
  percent: number;
  box: DiffBox | null;
}

export interface DiffOptions {
  threshold?: number;
  /** Forgive a pixel whose colour the other shot has within this many pixels (anti-aliasing shifted by a subpixel). */
  shift?: number;
}

function same(a: Uint8Array, i: number, b: Uint8Array, j: number, threshold: number): boolean {
  for (let k = 0; k < 3; k++)
    if (Math.abs((a[i + k] ?? 0) - (b[j + k] ?? 0)) > threshold) return false;
  return true;
}

/** Whether pixel (x, y) of `a` has a pixel of the same colour in `b` within `shift` pixels. */
function near(a: Rgba, b: Rgba, x: number, y: number, threshold: number, shift: number): boolean {
  const at = (y * a.width + x) * 4;
  for (let dy = -shift; dy <= shift; dy++)
    for (let dx = -shift; dx <= shift; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= b.width || ny >= b.height) continue;
      if (same(a.data, at, b.data, (ny * b.width + nx) * 4, threshold)) return true;
    }
  return false;
}

function whole(width: number, height: number): Diff {
  return {
    pixels: width * height,
    percent: 100,
    box: { left: 0, top: 0, right: width - 1, bottom: height - 1 },
  };
}

/** Counts the pixels that differ between the reference and the current shot, and the box around them. */
export function diffImages(reference: Rgba, current: Rgba, options: DiffOptions = {}): Diff {
  const { threshold = CHANNEL_THRESHOLD, shift = 0 } = options;
  const { width, height } = reference;
  if (width !== current.width || height !== current.height)
    return whole(Math.max(width, current.width), Math.max(height, current.height));
  let pixels = 0;
  const box = { left: width, top: height, right: -1, bottom: -1 };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if (same(reference.data, at, current.data, at, threshold)) continue;
      if (
        shift > 0 &&
        near(reference, current, x, y, threshold, shift) &&
        near(current, reference, x, y, threshold, shift)
      )
        continue;
      pixels++;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x);
      box.bottom = Math.max(box.bottom, y);
    }
  const percent = Math.round((pixels / (width * height)) * 10_000) / 100;
  return { pixels, percent, box: pixels ? box : null };
}
