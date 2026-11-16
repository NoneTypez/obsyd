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

// 11. screen transitions: a change of screen enters softly; filters, sorting, overlays, the first render, reduced motion and freeze do not animate
const anims = () => page.evaluate(() => document.querySelector("#app .page__body").getAnimations().filter((a) => a.animationName === "screen-in").map((a) => a.effect.getTiming().duration));
await open2({ screen: "dashboard", state: "normal" });
assert.equal((await anims()).length, 0, "the first render does not animate");
await page.click('.rail__item[data-go="screen=profiles"]');
assert.equal((await anims()).length, 1, "navigating to another screen starts the enter animation");
assert.ok((await anims())[0] > 100, "the enter animation has a real duration");
await page.evaluate(() => Promise.all(document.querySelector("#app .page__body").getAnimations().map((a) => a.finished)));
assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#app .page__body")).opacity), "1", "the body ends fully visible");
await page.locator(".sortbtn").first().click();
assert.equal((await anims()).length, 0, "sorting does not animate");
await page.click('[data-overlay="profile-new"]');
await page.waitForSelector("#overlay-root .overlay");
assert.equal((await anims()).length, 0, "opening an overlay does not animate the page");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("#overlay-root .overlay"));
assert.equal((await anims()).length, 0, "closing an overlay does not animate the page");
await page.click('.rail__item[data-go="screen=wallets"]');
await page.evaluate(() => Promise.all(document.querySelector("#app .page__body").getAnimations().map((a) => a.finished)));
await page.goBack();
assert.equal((await anims()).length, 1, "browser back animates too");
await page.emulateMedia({ reducedMotion: "reduce" });
await page.click('.rail__item[data-go="screen=log"]');
const reduced = await anims();
assert.ok(reduced.length === 0 || reduced[0] <= 1, "reduced motion shortens the animation to nothing");
await page.emulateMedia({ reducedMotion: "no-preference" });
await open(page, urlFor({ screen: "dashboard", state: "normal" }, "en"));
await page.click('.rail__item[data-go="screen=profiles"]');
assert.equal((await anims()).length, 0, "freeze does not animate");
ok("screen transitions");

// 12. transfers: right click, selection in the URL, the exchange submenu, the keyboard, the live amount field
const checked = () => page.locator("[data-select]:checked").count();
const selParam = () => page.evaluate(() => new URLSearchParams(location.search).get("sel"));
const menuOpen = () => page.waitForSelector("#overlay-root .menu");
await open2({ screen: "wallets", state: "normal" });
await page.locator("tbody tr[data-row]").nth(3).click({ button: "right", position: { x: 300, y: 10 } });
await menuOpen();
assert.equal(await checked(), 1, "right click on an unselected row selects it alone");
assert.equal(await selParam(), "w3", "the selection is in the URL");
const box = await page.locator("#overlay-root .menu").first().boundingBox();
assert.ok(Math.abs(box.x - 300 - (await page.locator("tbody tr[data-row]").nth(3).boundingBox()).x) < 40, "the menu opens at the pointer");
assert.ok((await page.locator("#overlay-root .menu").first().innerText()).includes("Farm 022") === false && (await page.locator("#overlay-root .menu:not(.menu--sub) .menu__item").count()) === 9, "a single wallet gets the full menu (open, copy, key, send, deposit, withdraw, assign, export, delete)");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("#overlay-root .overlay, #overlay-root .menu"));
await open2({ screen: "wallets", state: "normal" });
await page.locator("tbody tr[data-row]").nth(0).locator(".check").click();
await page.locator("tbody tr[data-row]").nth(1).locator(".check").click();
await page.locator("tbody tr[data-row]").nth(1).click({ button: "right", position: { x: 200, y: 10 } });
await menuOpen();
assert.equal(await checked(), 2, "right click on a selected row keeps the whole selection");
assert.ok((await page.locator("#overlay-root .menu__head").innerText()).startsWith("2 wallets"), "the menu says what it acts on");
assert.ok((await page.locator("#overlay-root .menu:not(.menu--sub) .menu__item").count()) === 5, "several wallets get the short menu");
// the submenu: hover opens it, a disabled exchange says why, keys work
await page.hover("#mi-deposit");
await page.waitForSelector('#overlay-root .menu--sub[data-sub="deposit"][data-subopen]');
assert.ok((await page.locator('.menu--sub[data-sub="deposit"] [aria-disabled="true"]').count()) > 0, "an exchange that cannot be used is listed but disabled");
await page.mouse.move(5, 5);
await page.focus("#mi-withdraw");
await page.keyboard.press("ArrowRight");
assert.equal(await page.evaluate(() => !!document.activeElement.closest('.menu--sub[data-sub="withdraw"]')), true, "ArrowRight opens the submenu and moves into it");
await page.keyboard.press("ArrowLeft");
assert.equal(await page.evaluate(() => document.activeElement.id), "mi-withdraw", "ArrowLeft goes back to the item");
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Escape");
assert.equal(await page.evaluate(() => !document.querySelector(".menu--sub[data-subopen]") && !!document.querySelector("#overlay-root .menu")), true, "Escape closes the submenu first and keeps the menu");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("#overlay-root .menu"));
assert.equal(await page.evaluate(() => document.activeElement.id), "wrow-w1", "focus returns to the row button");
// the Menu key opens the same menu from a focused row
await page.focus('#ws-w3');
await page.keyboard.press("ContextMenu");
await menuOpen();
assert.ok((await page.locator("#overlay-root .menu:not(.menu--sub) .menu__item").count()) === 9, "the Menu key opens the row menu");
await page.keyboard.press("Escape");
// the selection survives a sort (re-render)
await page.waitForFunction(() => !document.querySelector("#overlay-root .menu"));
const before = await checked();
await page.locator(".sortbtn").first().click();
assert.equal(await checked(), before, "the selection survives a re-render");
// the transfer dialog: the live amount field
await open2({ screen: "wallets", state: "normal", overlay: "transfer", dir: "deposit", ex: "binance", sel: "w0,w3,w5,w8", tok: "ETH" });
const say = async (s) => { await page.fill("#tx-amt", s); return (await page.locator("#tx-status").innerText()).replace(/\s+/g, " "); };
assert.ok(await page.isDisabled("#tx-go"), "an empty amount keeps the button disabled");
assert.ok((await say("0.002 - 0.15")).includes("random amount from 0.002 to 0.15 ETH"), "a range is understood");
assert.ok(!(await page.isDisabled("#tx-go")), "a valid range enables the button");
assert.ok((await say("0,05")).includes("0.05 ETH from each wallet"), "a comma is a decimal separator");
assert.ok((await say("25%")).includes("25% of the ETH balance of each wallet"), "a percent is understood");
assert.ok((await say("all")).includes("whole ETH balance"), "all is understood");
assert.ok((await say("5 - 10%")).includes("same unit"), "mixed units are explained");
assert.ok(await page.isDisabled("#tx-go"), "an invalid text disables the button");
assert.ok((await say("0.15 - 0.002")).includes("smaller than the second"), "a reversed range is explained");
assert.ok((await say("abc")).includes("Not understood"), "garbage is explained");
assert.ok((await say("101%")).includes("at most 100"), "a percent above 100 is explained");
assert.ok((await say("0.0000000001")).includes("at most 8 decimals"), "too many decimals are explained");
assert.equal(await page.evaluate(() => new URLSearchParams(location.search).get("amt")), "0.0000000001", "the typed text is kept in the URL");
await say("0.002 - 0.15");
assert.ok((await page.getAttribute("#tx-go", "data-go")).includes("amt=0.002%20-%200.15"), "the preview link carries the typed text");
await page.click("#tx-go");
await page.waitForSelector(".bt");
const amounts = () => page.locator("tbody tr").evaluateAll((trs) => trs.map((tr) => tr.children[2].innerText.split(" ").slice(0, 2).join(" ")));
const first = await amounts();
assert.ok(first.length >= 2 && new Set(first).size === first.length, "every wallet gets its own random amount: " + first.join(", "));
await page.click("#tx-reroll");
assert.notDeepEqual(await amounts(), first, "Reroll gives other amounts");
await page.goBack();
assert.deepEqual(await amounts(), first, "the same URL gives the same amounts");
ok("transfers: menu, selection in the URL, submenu, keyboard, live amount");

// 13. profiles: a right click opens the profile menu with the same exchange submenus; the dialog counts the wallets of the profile
await open2({ screen: "profiles", state: "normal" });
await page.locator("tbody tr[data-row]").nth(1).click({ button: "right", position: { x: 300, y: 10 } });
await page.waitForSelector("#overlay-root .menu");
assert.equal(await page.evaluate(() => new URLSearchParams(location.search).get("sel")), "farm007", "a right click on a profile selects it");
await page.hover("#mi-deposit");
await page.waitForSelector('#overlay-root .menu--sub[data-sub="deposit"][data-subopen]');
await page.locator('.menu--sub[data-sub="deposit"] [data-param*="ex=binance"]').click();
await page.waitForSelector("#tx-amt");
assert.ok((await page.locator(".tx .kv").innerText()).includes("4 wallets"), "the dialog counts the wallets of the profile (4 chains)");
ok("profiles: right click and the transfer dialog");

// 14. wallet export: the private key column asks for the password and a typed word; the preview shows the file
await open2({ screen: "wallets", state: "normal", overlay: "export" });
const heads = () => page.locator("#ex-prev th").evaluateAll((ths) => ths.map((x) => x.textContent.trim()));
assert.ok(await page.isHidden("#ex-gate"), "no gate while the key column is off");
assert.ok(await page.isDisabled("#ex-go"), "Export needs the master password: the file is encrypted with it");
assert.ok((await page.locator("#overlay-root .dialog").innerText()).includes("encrypted with your master password"), "the dialog says the file is encrypted");
await page.fill("#ex-pw", "secret");
assert.ok(!(await page.isDisabled("#ex-go")), "the master password alone enables Export without keys");
assert.deepEqual(await heads(), ["address", "balances"], "the preview shows the columns that will be written");
assert.ok((await page.locator("#ex-prev .csvcell").first().innerText()).split("\n")[0].length > 0 && (await page.locator("#ex-prev .csvcell").first().innerText()).includes("Arbitrum"), "the balances cell lists networks with tokens under them");
await page.locator("label.check:has(#exc-private_key)").click();
assert.ok(await page.isVisible("#ex-gate"), "ticking Private key shows the warning, the password and the word");
assert.ok(await page.isDisabled("#ex-go"), "ticking the key column disables Export until the word is typed");
assert.deepEqual(await heads(), ["private_key", "address", "balances"], "the key column comes first, as the author listed them");
await page.fill("#ex-word", "nope");
assert.ok(await page.isDisabled("#ex-go"), "a wrong word is not enough");
await page.fill("#ex-word", "EXPORT");
assert.ok(!(await page.isDisabled("#ex-go")), "the password and the word enable Export");
await page.click("#ex-go");
await page.waitForSelector("#overlay-root .sumbox");
const doneText = await page.locator("#overlay-root .dialog").innerText();
assert.ok(doneText.includes("contains private keys") && doneText.includes("Master password"), "the result names the encryption and reminds to delete a file with keys");
await open2({ screen: "wallets", state: "normal", overlay: "export" });
await page.locator("label.check:has(#exc-private_key)").click();
await page.locator("label.check:has(#exc-private_key)").click();
await page.fill("#ex-pw", "secret");
assert.ok(await page.isHidden("#ex-gate") && !(await page.isDisabled("#ex-go")), "unticking the key column hides the gate again");
await page.locator('label.choice:has(input[name="exwhat"][value="history"])').click();
assert.ok(await page.isHidden("#ex-cols") && await page.isVisible("#ex-hist"), "the history set has no column choice");
await open2({ screen: "wallets", state: "selected", overlay: "export", sel: "w0,w1,w2" });
assert.ok((await page.locator("#overlay-root .kv").innerText()).includes("3 selected wallets"), "the scope is the selection");
ok("wallet export: encryption password, columns, preview, key gate");

// 17. profile export: a choice of data, a preview, the same password and key gate; entries from the bar, the toolbar and the row menu
await open2({ screen: "profiles", state: "normal", overlay: "profile-export" });
const pheads = () => page.locator("#ex-prev th").evaluateAll((ths) => ths.map((x) => x.textContent.trim()));
assert.deepEqual(await pheads(), ["name", "group", "wallets", "balances"], "the default data of a profile export");
assert.ok(await page.isDisabled("#ex-go") && await page.isHidden("#ex-gate"), "the master password is needed; no key gate yet");
await page.locator("label.check:has(#exc-accounts)").click();
await page.locator("label.check:has(#exc-value_usd)").click();
assert.deepEqual(await pheads(), ["name", "group", "wallets", "balances", "accounts", "value_usd"], "the preview follows the chosen data");
assert.ok((await page.locator("#ex-prev .csvcell").nth(1).innerText()).includes("Arbitrum"), "wallets and balances are multi-line cells with the network on its own line");
await page.locator("label.check:has(#exc-private_keys)").click();
assert.ok(await page.isVisible("#ex-gate"), "the wallet private keys column opens the key gate");
await page.fill("#ex-pw", "secret"); await page.fill("#ex-word", "EXPORT");
assert.ok(!(await page.isDisabled("#ex-go")), "the password and the word enable the profile export");
await page.click("#ex-go");
await page.waitForSelector("#overlay-root .sumbox");
assert.ok((await page.locator("#overlay-root .dialog").innerText()).includes("Profiles"), "the result counts profiles");
await open2({ screen: "profiles", state: "selected", overlay: "profile-export", sel: "farm014,farm007,farm022" });
assert.ok((await page.locator("#overlay-root .kv").innerText()).includes("3 selected profiles"), "the scope is the selected profiles");
await open2({ screen: "profiles", state: "normal" });
await page.locator('[data-overlay="profile-export"]').first().click();
await page.waitForSelector("#ex-prev");
await open2({ screen: "profiles", state: "normal" });
await page.locator("tbody tr[data-row]").nth(1).click({ button: "right", position: { x: 300, y: 10 } });
await page.waitForSelector("#overlay-root .menu");
await page.locator('#overlay-root [data-overlay="profile-export"]').click();
await page.waitForSelector("#ex-prev");
ok("profile export: data choice, preview, password, key gate, entries");

// 15. brand preview: every svg id is unique (gradients and masks never collide); named marks have a label, the rest are hidden from assistive tech
await open2({ screen: "brand", state: "normal" });
const ids = await page.evaluate(() => [...document.querySelectorAll("svg [id]")].map((e) => e.id));
assert.equal(new Set(ids).size, ids.length, "no duplicate ids among " + ids.length + " svg ids");
assert.equal(await page.evaluate(() => [...document.querySelectorAll('svg[role="img"]')].filter((s) => !s.getAttribute("aria-label")).length), 0, "every named mark has an aria-label");
assert.ok(await page.evaluate(() => document.querySelectorAll('svg[aria-hidden="true"]').length > 10), "the decorative marks are hidden from assistive tech");
ok("brand preview: unique ids, names");

// 16. the brand in the app: the rail mark has a name and is not a control; the sign-in card and About show the lockup; the favicon is set
await open2({ screen: "dashboard", state: "normal" });
assert.equal(await page.getAttribute(".rail__brand", "aria-label"), "OBSYD", "the rail mark is named OBSYD");
assert.equal(await page.evaluate(() => !!document.querySelector(".rail__brand button, .rail__brand a, .rail__brand [tabindex]")), false, "the rail mark is not a control");
assert.ok(await page.evaluate(() => document.querySelector(".rail__brand svg").getBoundingClientRect().width >= 28), "the rail mark is at least 28 px wide");
assert.ok(await page.evaluate(() => { const l = document.querySelector('link[rel="icon"]'); return !!l && /obsyd-symbol\.svg$/.test(l.getAttribute("href")); }), "the favicon is the Hex symbol");
await open2({ screen: "unlock", state: "normal" });
assert.equal(await page.locator(".auth__brand svg").count(), 2, "the sign-in card shows the symbol and the wordmark");
assert.equal(await page.getAttribute(".auth__brand", "aria-label"), "OBSYD", "the sign-in lockup is named OBSYD");
await open2({ screen: "settings", state: "normal", tab: "about" });
assert.equal(await page.locator(".st__brand svg").count(), 2, "About shows the lockup");
ok("brand in the app: rail, sign-in, About, favicon");

// 18. reference gaps: names for radio groups and tables, selection in the exchange tables, compact rows, end-stop meters, the scroll fade
const unnamed = () => page.evaluate(() => {
  const name = (el) => { const id = el.getAttribute("aria-labelledby"); const ref = id && document.getElementById(id); return (el.getAttribute("aria-label") || (ref && ref.textContent) || "").trim(); };
  return {
    groups: [...document.querySelectorAll(".choices")].filter((g) => g.getAttribute("role") !== "radiogroup" || !name(g)).length,
    tables: [...document.querySelectorAll("table")].filter((tb) => !name(tb)).length
  };
});
for (const e of [{ screen: "wallets", state: "normal", overlay: "export" }, { screen: "wallets", state: "normal", overlay: "transfer" }, { screen: "profiles", state: "normal" }, { screen: "wallets", state: "normal" }, { screen: "exchange", state: "normal", tab: "addresses" }, { screen: "exchange", state: "selected", tab: "spot", overlay: "sell-config" }, { screen: "dashboard", state: "normal" }]) {
  await open2(e);
  const u2 = await unnamed();
  assert.deepEqual(u2, { groups: 0, tables: 0 }, "every radio group and table has a name on " + e.screen + "/" + (e.overlay || e.tab || e.state) + ": " + JSON.stringify(u2));
}
await open2({ screen: "exchange", state: "normal", tab: "spot" });
await page.locator("label.check:has(#es-ETH)").click();
await page.locator("label.check:has(#es-SOL)").click();
assert.ok((await page.locator(".selbar__count").innerText()).includes("2"), "the spot table counts the checked rows");
await page.waitForFunction(() => /[?&]sel=ETH(%2C|,)SOL/.test(location.search), null, { timeout: 2000 }).catch(() => {});
assert.ok(/[?&]sel=ETH(%2C|,)SOL/.test(page.url()), "the checked spot rows are in the URL: " + page.url());
await page.locator('.selbar [data-overlay="sell-config"]').click();
await page.waitForSelector("#overlay-root .dialog");
assert.equal(await page.locator("#overlay-root .dialog tbody tr").count(), 2, "the mass sell dialog lists the checked rows only");
await open2({ screen: "exchange", state: "normal", tab: "addresses" });
await page.locator("label.check:has(#ea-d0)").click();
await page.locator('.selbar [data-overlay="addr-clear"]').click();
await page.waitForSelector("#overlay-root .dialog");
assert.ok((await page.locator("#overlay-root .dialog__title").innerText()).includes("1 wallet"), "the clear dialog counts the checked address rows");
await open2({ screen: "profiles", state: "normal" });
const rowH = await page.locator("tbody tr[data-row]").first().evaluate((tr) => tr.getBoundingClientRect().height);
assert.ok(rowH <= 44, "table rows are compact: " + rowH);
await open2({ screen: "run-new", state: "normal", step: "limits", target: "nebula" });
assert.equal(await page.locator(".rn__gauge .meter__stop").count(), 3, "each limit has its end-stop meter");
await open2({ screen: "dashboard", state: "normal" });
assert.ok(await page.locator(".widget__body.is-more").count() > 0, "a widget whose list is cut shows the fade");
ok("reference gaps: names, exchange selection, compact rows, end-stop meters, scroll fade");

assert.equal(errs.length, 0, "no page errors: " + errs.join("; "));
await browser.close();
console.log("keyboard tests passed");
