# Interface prototype (P2): structure and rules

The prototype is the interface reference for the future implementation (Tauri 2 + React + TypeScript). It is static, has no bundler, and uses fictional data. Every screen exists in all required states and in two languages.

## `prototype/` files
| File | Role |
|---|---|
| `index.html` | loads everything; without parameters it shows an index of the registry entries |
| `tokens.css` | the **only** place for colour, size, shadow, layer and duration literals |
| `base.css`, `components.css`, `screens.css`, `<module>.css` | styles; `var(--...)` only |
| `strings.js` | the **only** place for texts; keys `module.element.state`, EN and RU in pairs |
| `format.js` | numbers, money (integer cents), dates, plurals (`Intl`) |
| `amount.js` | the smart amount: parse one text (exact, percent, range, `all`), plan per-wallet amounts; pure functions, unit-tested (`tools/p2/amount.test.mjs`) |
| `brand.js` | the OBSYD marks, Hex and Metal (inline SVG builder; `node tools/p2/brand.mjs` writes `assets/brand/*.svg`, see `docs/BRAND.md`) |
| `txdata.js` | deterministic demo helpers for transfers: wallet tokens and balances, which exchange holds an address for which wallet, exchange account balances, the cells of a wallet and a profile row |
| `exportdata.js` | the 17 export data sets (columns, secret columns, sample rows, the open CSV builder `O.exp.csv`) |
| `data.js` | fictional deterministic data |
| `icons.js` | one icon set, stroke `--icon-stroke` |
| `ui.js`, `layout.js` | shared markup builders (buttons, fields, dialogs, meters, ...) |
| `screens/<module>.js` | screens and overlays of a module (`screens/transfer.js`: the row context menu, exchange submenus, the transfer dialog; `screens/exports.js`: the one export dialog) |
| `registry.js` | the list of all screens x states x overlays |
| `app.js` | URL routing, shell, overlays, event delegation |

## URL contract
`?screen=&state=&overlay=&lang=&net=&freeze=` plus `network, period, target, tab, group, owner, step, ex, sort, by, run` and the transfer parameters `sel, src, dir, tok, amt, seed, sub, acc` (`run=<run id>` filters the log by one run; `by=<column key>` with `sort=asc|desc` sorts a table, an unknown or missing `by` falls back to the table's default sort). A new parameter is added in three places: `app.js` (`ctx`), `registry.js` (`urlFor`), `tools/p2/lib.mjs` (`urlFor`). For a screen with tabs or steps the registry entry name is extended in the `e.name` condition, otherwise screenshots overwrite each other.

## Table sorting
`u.sorter(c, spec)` in `ui.js` builds sortable headers (`th[aria-sort]` with a `.sortbtn` button, `data-keep` so focus survives the re-render) and sorts rows stably: numbers as numbers (money in cents, dates as timestamps), text with a natural, case-insensitive compare. `spec.def` is the default column and direction (the value column, descending, where a table has one). A new sortable table passes its getters in `spec.cols` and adds one registry entry.

## Screen transitions
A change of screen, card tab, wizard step or exchange (the key `screen|tab|step|ex`) makes the page header and body enter like a modal: `opacity` and a `--motion-shift` translate over `--dur-slow` with `--ease-out` (`.is-entering`, `@keyframes screen-in` in `components.css`, set in `render()` in `app.js`). Filters, sorting, selection, language, `state=` and overlays keep the key and do not animate; the first render and an open overlay skip it (an overlay is anchored to the settled layout). `prefers-reduced-motion` and `freeze` switch it off. There is no exit animation, as for modals.

## Transfers (wallets and profiles <-> exchanges)
- **Selection lives in the URL.** `sel` holds the ids of the checked rows (`*` = every row, empty = none, absent = the demo default of the `selected` state). A checkbox change rewrites `sel` with `history.replaceState` (no re-render), so a menu, a dialog or any re-render sees the selection. Rows carry `data-id`; the "..." button of a row carries `data-ctx="wallets|profiles"`.
- **One row menu, four ways in:** a right click on a row, its "..." button, the "Actions" button of the selection bar, and the Menu key or Shift+F10 on a focused row. A right click on an unselected row selects it alone; on a selected row it keeps the selection. A right click opens the menu at the pointer, the others anchor it to the button; a menu never leaves the window. The menu is the overlay `wallet-menu` (wallets) or `row-menu` (profiles); a muted header says what it acts on.
- **Exchange submenus.** "Deposit to exchange" and "Withdraw from exchange" open a second `role=menu` beside the item (hover, ArrowRight or Enter; ArrowLeft closes it; Escape closes the submenu first, then the menu). It is shown by `data-subopen` in place, never by a re-render; `sub=deposit|withdraw` renders it open for captures. An exchange row is disabled, with the reason, when it is not connected, when it does not answer (withdrawal), or when none of the chosen wallets has a deposit address there; when only some have none, the row stays enabled and says how many are skipped.
- **The transfer dialog** (`overlay=transfer&dir=deposit|withdraw&ex=<id>&src=wallets|profiles&sel=...`, optionally `tok`, `acc`, `amt`, `seed`) is the only deposit and withdrawal dialog; the Exchange screen buttons open it too (no `sel` = every wallet that has an address there). Exchange, source account and token are selects that write `ex`, `acc`, `tok` to the URL; the typed amount is kept in `amt`.
- **The smart amount** (`amount.js`): `0.5` or `0,5` exact; `25%` of the balance of the transferred token at the source (the wallet for a deposit, the exchange account for a withdrawal); `0.002 - 0.15` or `10% - 30%` a range, every wallet gets its own random value; `all` (and the words from `tx.amount.words`) the whole balance minus the gas reserve of a native token. One regular expression checks the syntax on every keystroke; a line under the field says how the text is understood, the total, and which wallets are skipped (no address, not enough balance); a withdrawal whose total exceeds the account balance is blocked. Random values come from `seed` and the wallet id, so the same URL shows the same amounts; "Reroll amounts" in the preview raises `seed`.
- **The batch preview** (`screens/batch.js`) builds its operations from the URL when `amt` is present (token amount and value, from, to, fee, skipped list) and keeps the old static demo otherwise; the dry-run and queue states adapt to any number of operations.

## CSV exports: everything, as open files
Every export is a **plain, open `.csv`** (UTF-8, quoting as RFC 4180, header names are a machine format and are not translated); nothing is encrypted and there is no "decrypt" action (decision 0022 of the owner). Only the **backup** (Settings, Security) stays encrypted. The app can export **all information**, in part or completely: 17 data sets, defined in `exportdata.js` (`O.exp`): `wallets`, `profiles` (accounts and proxy included), `balances`, `transactions`, `exchanges`, `exchange_balances`, `exchange_addresses`, `projects`, `project_tasks`, `project_volume`, `runs`, `run_events`, `audit`, `plugins`, `settings`, `prices`, `snapshots`. A data set lists its columns; each is open or **secret** (`wallets.private_key`, `profiles.proxy_password`, `profiles.account_secrets`, `profiles.private_keys`, `exchanges.api_key`, `exchanges.api_secret`, `exchanges.passphrase`, `settings.service_api_key`). The demo rows are fictional; the preview shows the header and two sample rows, a secret cell is a placeholder.

**One dialog for all** (`screens/exports.js`, `u.dialog({ xl: true, tall: true })`). The list of data sets sits on the left (a tick, the name, the row count; "All data sets"; "Include all secret columns"); the right side shows the focused set: its row scope (the checked rows of the table it was opened from, or all rows; a period for the logs), its columns (a tick each, "All columns", a lock on secret ones) and the preview. Below: a summary (`N data sets · M rows · K secret columns`) and one line that says the **system window** will ask where to save the file and that its name can be changed (a folder with `obsyd-export-<date>` and one file per set when several are chosen). The app draws no file chooser. A secret column ticked anywhere opens the gate: an amber warning above the lists, the master password and the typed word `EXPORT` in the left column; Export stays disabled until both are filled. Without a secret column Export needs no password. The live state stays in the DOM (`O.tx.exportLive`), the selection of a table counts only for that table's own set. Result: a summary box (where, how many sets and rows, the columns or the list of files) and, when secrets are inside, a reminder to delete the files.

**Entries.** Settings, Data tab (`tab=data`): a card "Export data to CSV" with "Choose data..." (`overlay=data-export`, nothing ticked) and "Export everything" (`data-export-all`), and a table of all data sets (rows, secret columns). "Export CSV" buttons open the same dialog with the table's own set ticked: wallets (`export`), profiles (`profile-export`, also from the selection bar, the toolbar and the row menu), exchanges and exchange tabs (`exchange-export`: accounts, balances, addresses), projects and project tabs (`project-export`), runs (`run-export`), plugins (`plugin-export`), the log (`log-export`, `log-export-audit`). States of a family: `<name>`, `<name>-keys`, `<name>-keys-ready`, `<name>-done`, `<name>-done-keys`; the Data tab adds `data-export-all` and `data-export-select`. The tests are `tools/p2/csv.test.mjs` (file format, every data set, secrets never in the interface data) and the export sections of `tools/p2/a11y.mjs`.

## Selection
A checked row (`.col-check input:checked`) gets the ink wash (`--wash-bleed`) through CSS alone, so live checking works without script; row hover is a neutral lift (`--overlay-hover`).

## Code rules
- No `px`, `#hex` or `rgb()` outside `tokens.css`; a new size means a new token.
- Texts only from `strings.js`; plurals `key.one|few|many|other` (EN: one, other; RU: all four); building phrases from pieces is forbidden. Proper names live in `data.js`.
- Money is integer cents, formatted at render time (`f.usd`).
- Motion uses only `transform` and `opacity`; `prefers-reduced-motion` and `freeze` turn it off.
- A state is never conveyed by colour alone (word + icon); a dangerous action opens a confirmation dialog.
- Functional text at least 11 px, tap targets at least 32 px, AA contrast, visible focus, the page does not scroll (cards scroll themselves), no horizontal scrollbars at 1200x800.
- Forbidden: a coloured `border-left` thicker than 1 px, glow shadows, gradient text, emoji, nested cards.

## Tools (`tools/p2`)
- `node check.mjs [--filter text|module number]`: every state x EN/RU x 1440x900 and 1200x800: literals outside tokens, EN/RU pairs and plurals, document scroll, text overflow, font and target sizes, console errors.
- `node errcheck.mjs <screen> <state> [overlay] [lang]`: quick check of one state.
- `node interact.mjs`: dashboard edit-mode test.
- `node shoot.mjs [--filter ...] [--lang en|ru|both]`: 1440x900 screenshots into `.impeccable/review/shots/` (not in git).
- `node sheet.mjs <lang> <prefix,...> <out.png> <cols>`: a contact sheet from screenshots.

## How to add a module
Data (`data.js`) -> EN+RU strings (`strings.js`) -> screens (`screens/<module>.js`) -> styles (`<module>.css`) -> include in `index.html` -> entries in `registry.js` -> `errcheck` -> `check.mjs` -> `shoot` and review the screenshots (EN and RU) -> pull request.
