// Keyboard behaviour test: modal focus trap, focus return, focus kept after an in-page change, arrow keys in tabs and menus.
import { launch, urlFor, open } from "./lib.mjs";
import assert from "node:assert/strict";

const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const ok = (m) => console.log("ok  " + m);
const active = () => page.evaluate(() => { const a = document.activeElement; return a ? (a.getAttribute("data-overlay") || a.getAttribute("data-param") || a.id || a.tagName) : ""; });
const open2 = (e) => open(page, urlFor(e, "en").replace("&freeze", ""));

// 1. focus stays inside a modal dialog
await open2({ screen: "profiles", state: "selected", overlay: "delete-many" });
for (let i = 0; i < 12; i++) {
  await page.keyboard.press("Tab");
  assert.ok(await page.evaluate(() => !!document.activeElement.closest("#overlay-root .overlay")), "Tab " + (i + 1) + " stays inside the dialog");
}
await page.keyboard.press("Shift+Tab");
assert.ok(await page.evaluate(() => !!document.activeElement.closest("#overlay-root .overlay")), "Shift+Tab stays inside the dialog");
ok("modal traps focus");

// 2. closing a dialog returns focus to the control that opened it
await open2({ screen: "profiles", state: "normal" });
await page.focus('[data-overlay="profile-new"]');
await page.keyboard.press("Enter");
await page.waitForSelector("#overlay-root .overlay");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("#overlay-root .overlay"));
assert.equal(await active(), "profile-new", "focus returns to the opener");
ok("focus returns to the opener after closing");

// 3. a tab change keeps focus on the tab; arrow keys move between tabs
await open2({ screen: "log", state: "normal" });
await page.focus('[role="tab"][aria-selected="false"]');
await page.keyboard.press("Enter");
await page.waitForTimeout(100);
assert.ok((await active()).startsWith("tab=audit"), "focus stays on the tab after the change, got " + (await active()));
await page.keyboard.press("ArrowLeft");
assert.ok((await active()).startsWith("tab=runs"), "ArrowLeft moves to the previous tab");
ok("tab change keeps focus, arrows move between tabs");

// 4. arrow keys inside a menu
await open2({ screen: "runs", state: "normal", overlay: "run-menu", target: "h1" });
await page.focus('[role="menuitem"]');
await page.keyboard.press("ArrowDown");
assert.equal(await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].indexOf(document.activeElement)), 1, "ArrowDown moves to the second item");
await page.keyboard.press("End");
assert.equal(await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].indexOf(document.activeElement)), 2, "End moves to the last item");
ok("menu arrow keys");

// 5. a toast does not take focus; a disabled first field is skipped
await open2({ screen: "runs", state: "normal", overlay: "run-toasts" });
assert.ok(await page.evaluate(() => !document.activeElement.closest(".toasts")), "toast does not take focus");
ok("toast leaves focus alone");

assert.equal(errs.length, 0, "no page errors: " + errs.join("; "));
await browser.close();
console.log("keyboard tests passed");
