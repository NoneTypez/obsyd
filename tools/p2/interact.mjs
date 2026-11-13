// Interaction test for the dashboard edit mode (drag, resize, size menu, remove, add, reset, persistence).
import { launch, INDEX } from "./lib.mjs";
import assert from "node:assert/strict";

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const url = INDEX + "?screen=dashboard&state=edit&lang=en";
await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.goto(url);
await page.waitForFunction(() => window.__ready === true);
const layout = () => page.evaluate(() => OBSYD.layout.current().map((i) => ({ ...i })));
const get = async (id) => (await layout()).find((i) => i.id === id);
const noOverlap = (items) => items.every((a, i) => items.every((b, j) => i === j || !(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)));
const center = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const ok = (m) => console.log("ok  " + m);

// 1. drag "top" onto the top-left (swap with balance region)
const before = await get("top");
const g = await center('[data-widget="top"] [data-grip]');
const target = await center('[data-widget="balance"]');
await page.mouse.move(g.x, g.y); await page.mouse.down();
await page.mouse.move(g.x + 20, g.y - 40, { steps: 4 });
await page.mouse.move(target.x - 200, target.y - 100, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(400);
const after = await get("top"), l1 = await layout();
assert.ok(after.y < before.y || after.x !== before.x, "top widget moved");
assert.ok(noOverlap(l1), "no overlaps after drag");
ok(`drag: top ${before.x},${before.y} -> ${after.x},${after.y}; no overlaps`);

// 2. resize "quotes" from its corner handle
const q0 = await get("quotes");
const h = await center('[data-widget="quotes"] [data-resize]');
await page.mouse.move(h.x, h.y); await page.mouse.down();
await page.mouse.move(h.x - 120, h.y + 120, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(400);
const q1 = await get("quotes"), l2 = await layout();
assert.ok(q1.w !== q0.w || q1.h !== q0.h, "quotes resized");
assert.ok(q1.w >= 3 && q1.w <= 4 && q1.h >= 3, "resize within limits");
assert.ok(noOverlap(l2), "no overlaps after resize");
ok(`resize: quotes ${q0.w}x${q0.h} -> ${q1.w}x${q1.h}`);

// 3. size menu
await page.click("#size-balance");
await page.waitForSelector('.menu [data-resize-to="balance,8,3"]');
await page.click('.menu [data-resize-to="balance,8,3"]');
await page.waitForTimeout(200);
const b1 = await get("balance");
assert.equal(`${b1.w}x${b1.h}`, "8x3");
assert.ok(noOverlap(await layout()));
ok("size menu: balance -> 8x3, no overlaps");

// 4. remove + add from the gallery
await page.click('[data-remove="log"]');
assert.ok(!(await layout()).some((i) => i.id === "log"), "log removed");
await page.click("text=Add widget");
await page.waitForSelector(".gallery__item");
const names = await page.locator(".gallery__name").allTextContents();
assert.ok(names.includes("Recent log"), "gallery offers the removed widget");
await page.click('[data-add="log"]');
await page.waitForTimeout(200);
const l3 = await layout();
assert.ok(l3.some((i) => i.id === "log") && noOverlap(l3), "log re-added without overlap");
ok("remove + add via gallery");

// 5. persistence and reset
await page.keyboard.press("Escape");
await page.reload(); await page.waitForFunction(() => window.__ready === true);
const persisted = await get("balance");
assert.equal(`${persisted.w}x${persisted.h}`, "8x3", "layout persisted");
await page.click("#dash-reset");
await page.waitForTimeout(100);
const reset = await get("balance");
assert.equal(`${reset.w}x${reset.h}`, "6x3", "reset restores defaults");
ok("persistence and reset");

// 6. keyboard move
await page.focus('[data-widget="stats"] [data-grip]');
const s0 = await get("stats");
await page.keyboard.press("ArrowLeft");
const s1 = await get("stats");
assert.ok(s1.x === s0.x - 1 && noOverlap(await layout()), "arrow left moves the widget one column without overlap");
ok("keyboard handle responds");

assert.equal(errs.length, 0, "no page errors: " + errs.join("; "));
await browser.close();
console.log("interaction tests passed");
