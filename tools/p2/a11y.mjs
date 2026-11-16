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

// 6. sortable headers: default sort is exposed, a click flips it and keeps focus on the header, numbers sort as numbers, the sort is stable
const names = () => page.evaluate(() => [...document.querySelectorAll("tbody tr[data-row] .rowlink .ellipsis")].map((n) => n.textContent.trim()));
await open2({ screen: "profiles", state: "normal" });
assert.equal(await page.getAttribute("th:has(#sort-usd)", "aria-sort"), "descending", "value is sorted descending by default");
assert.equal((await names())[0], "Farm 014", "default order starts with the largest value");
await page.focus("#sort-name");
await page.keyboard.press("Enter");
await page.waitForTimeout(100);
assert.equal(await page.getAttribute("th:has(#sort-name)", "aria-sort"), "ascending", "first click on a name column sorts ascending");
assert.equal(await page.evaluate(() => document.activeElement.id), "sort-name", "focus stays on the header after the sort");
assert.equal((await names())[0], "Farm 007");
await page.keyboard.press("Enter");
await page.waitForTimeout(100);
assert.equal(await page.getAttribute("th:has(#sort-name)", "aria-sort"), "descending", "second click flips the direction");
assert.equal((await names())[0], "Farm 051");
assert.equal(await page.getAttribute("th:has(#sort-usd)", "aria-sort"), "none", "other columns report none");
await open2({ screen: "profiles", state: "many", by: "usd", sort: "asc" });
const shown = await page.evaluate(() => [...document.querySelectorAll("tbody tr[data-row] .rowlink .ellipsis")].map((n) => n.textContent.trim()));
const expect = await page.evaluate(() => window.OBSYD.data.profiles.many.map((p, i) => ({ n: p.name, u: p.usd, i })).sort((a, b) => a.u - b.u || a.i - b.i).map((p) => p.n));
assert.deepEqual(shown, expect, "money sorts as a number and ties keep the data order");
ok("table sorting: aria-sort, focus kept, numeric and stable");

// 7. a checked row gets the wash, an unchecked one does not; checking a row live adds it
await open2({ screen: "profiles", state: "selected" });
const bg = (n) => page.evaluate((i) => getComputedStyle(document.querySelectorAll("tbody tr[data-row]")[i]).backgroundImage, n);
assert.ok((await bg(0)).includes("linear-gradient"), "selected row has the wash");
assert.equal(await bg(5), "none", "unselected row has no wash");
await page.locator("tbody tr[data-row]").nth(5).locator(".check").click();
assert.ok((await bg(5)).includes("linear-gradient"), "checking a row live adds the wash");
ok("selected-row wash");

// 8. deleting profiles waits for the typed number (one profile: 1, a selection: the count) and says what goes with them
await open2({ screen: "profiles", state: "selected", overlay: "delete-many" });
assert.ok(await page.isDisabled("#pd-go"), "delete is disabled until the number is typed");
await page.fill("#pd-n", "2");
assert.ok(await page.isDisabled("#pd-go"), "a wrong number keeps it disabled");
await page.fill("#pd-n", "3");
assert.ok(!(await page.isDisabled("#pd-go")), "the right number enables it");
assert.ok((await page.locator(".sumbox").innerText()).includes("Passwords deleted"), "the box lists the consequences");
await open2({ screen: "profile", state: "normal", overlay: "delete-one" });
await page.fill("#pd-n", "1");
assert.ok(!(await page.isDisabled("#pd-go")), "one profile asks for 1");
ok("typed confirmation for profile deletion");

// 9. spot order: choosing Limit enables the price field and keeps what was typed; Market disables it again
await open2({ screen: "exchange", state: "normal", tab: "spot", overlay: "order" });
assert.ok(await page.isDisabled("#or-price"), "market order: the price field is disabled");
await page.fill("#or-amt", "777");
await page.locator('input[name="otype"][value="limit"]').check();
assert.ok(!(await page.isDisabled("#or-price")), "choosing Limit enables the price field");
assert.equal(await page.inputValue("#or-amt"), "777", "the amount typed before the switch survives");
await page.fill("#or-price", "0.91");
assert.equal(await page.inputValue("#or-price"), "0.91", "a limit price can be typed");
await page.locator('input[name="otype"][value="market"]').check();
assert.ok(await page.isDisabled("#or-price"), "choosing Market disables it again");
await page.locator('input[name="otype"][value="limit"]').check();
assert.equal(await page.inputValue("#or-price"), "0.91", "the typed price comes back with Limit");
await open2({ screen: "exchange", state: "normal", tab: "spot", overlay: "order-limit" });
assert.ok(!(await page.isDisabled("#or-price")), "the limit state opens with the price enabled");
ok("limit order price");

// 10. the account row menu has no rights item; the rights cell opens the rights dialog
await open2({ screen: "exchange", state: "normal", tab: "accounts", overlay: "acc-menu", target: "a1" });
assert.equal(await page.locator("#overlay-root .menu__item").count(), 3, "the account menu keeps three items: edit, addresses, remove");
assert.ok(!(await page.locator("#overlay-root .menu").innerText()).includes("rights"), "no rights item in the menu");
await open2({ screen: "exchange", state: "normal", tab: "accounts" });
await page.locator(".rights-btn").first().click();
await page.waitForSelector("#overlay-root .overlay");
assert.ok((await page.locator("#overlay-root .dialog").innerText()).includes("Withdraw"), "the rights cell opens the rights dialog");
ok("account menu and rights cell");

assert.equal(errs.length, 0, "no page errors: " + errs.join("; "));
await browser.close();
console.log("keyboard tests passed");
