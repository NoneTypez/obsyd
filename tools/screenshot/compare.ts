import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium } from "playwright-core";

// A tool page, not product UI: the two shots next to each other under plain captions.
// It gives no verdict; a person looks at it and lists the differences.
export const COMPARE_PADDING = 16;
const CAPTION_HEIGHT = 24;

function dimensions(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

function page(reference: Buffer, current: Buffer): string {
  const image = (png: Buffer) => `<img src="data:image/png;base64,${png.toString("base64")}">`;
  return `<body style="margin:0;padding:${COMPARE_PADDING}px;background:#888;font:14px/${CAPTION_HEIGHT}px sans-serif;color:#fff">
<div style="display:flex;gap:${COMPARE_PADDING}px;align-items:flex-start">
<figure style="margin:0"><figcaption style="height:${CAPTION_HEIGHT}px">reference</figcaption>${image(reference)}</figure>
<figure style="margin:0"><figcaption style="height:${CAPTION_HEIGHT}px">now</figcaption>${image(current)}</figure>
</div></body>`;
}

export async function composeComparison(
  referenceFile: string,
  currentFile: string,
  outFile: string,
): Promise<void> {
  if (!existsSync(referenceFile))
    throw new Error(`reference screenshot not found: ${referenceFile}`);
  if (!existsSync(currentFile)) throw new Error(`current screenshot not found: ${currentFile}`);
  const reference = readFileSync(referenceFile);
  const current = readFileSync(currentFile);
  const a = dimensions(reference);
  const b = dimensions(current);
  const width = COMPARE_PADDING * 3 + a.width + b.width;
  const height = COMPARE_PADDING * 2 + CAPTION_HEIGHT + Math.max(a.height, b.height);

  mkdirSync(dirname(outFile), { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await tab.setContent(page(reference, current));
    await tab.screenshot({ path: outFile });
  } finally {
    await browser.close();
  }
}
