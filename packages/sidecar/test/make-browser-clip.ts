// Writes `fixtures/browser/clip.webm` (PL03): four seconds of a moving square on a small canvas, recorded by the
// system Chrome's own MediaRecorder, so the browser tests have a video to play without a codec tool on the machine.
// Run once: `node packages/sidecar/test/make-browser-clip.ts`. The clip is test data and shows nothing real. The
// recording runs in the page, so it is given as text: the sidecar's TypeScript has no DOM types.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const RECORD = `(async () => {
  const seconds = 4;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 48;
  const draw = canvas.getContext("2d");
  const recorder = new MediaRecorder(canvas.captureStream(15), {
    mimeType: "video/webm;codecs=vp8",
    videoBitsPerSecond: 40000,
  });
  const chunks = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const done = new Promise((resolve) => { recorder.onstop = resolve; });
  recorder.start();
  const started = performance.now();
  await new Promise((resolve) => {
    const frame = () => {
      const elapsed = (performance.now() - started) / 1000;
      draw.fillStyle = "#202020";
      draw.fillRect(0, 0, 64, 48);
      draw.fillStyle = "#c0c0c0";
      draw.fillRect(Math.round(elapsed * 12) % 56, 20, 8, 8);
      if (elapsed < seconds) requestAnimationFrame(frame);
      else resolve();
    };
    frame();
  });
  recorder.stop();
  await done;
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
})()`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
const base64 = (await page.evaluate(RECORD)) as string;
await browser.close();
const target = new URL("fixtures/browser/", import.meta.url);
mkdirSync(target, { recursive: true });
writeFileSync(new URL("clip.webm", target), Buffer.from(base64, "base64"));
