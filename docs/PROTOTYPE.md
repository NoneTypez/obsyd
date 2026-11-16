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
| `txdata.js` | deterministic demo helpers for transfers: wallet tokens and balances, which exchange holds an address for which wallet, exchange account balances |
| `data.js` | fictional deterministic data |
| `icons.js` | one icon set, stroke `--icon-stroke` |
| `ui.js`, `layout.js` | shared markup builders (buttons, fields, dialogs, meters, ...) |
| `screens/<module>.js` | screens and overlays of a module (`screens/transfer.js`: the row context menu, exchange submenus, the transfer dialog) |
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

## CSV exports: wallets and profiles
Both exports are **encrypted with the master password** (the same as the app): the dialog always asks for it, Export stays disabled until it is typed, and the file name ends in `.csv.obsyd`. The profile export (`overlay=profile-export`, from the selection bar, the toolbar and the row menu) lets the author choose the data: `name`, `group`, `wallets` (a network line and an address line each), `balances` (per network and token), optional `private_keys` (gated like the wallet key column), `proxy`, `accounts` (service and login, no secrets), `progress`, `value_usd`; `T.profileCells`, `T.csvProfiles` and `T.selectedProfiles` in `txdata.js` build it. The text below describes the wallet export; the profile dialog is the same component with its own columns.

## Wallet CSV export
`overlay=export` (WL-11) acts on the selection (`sel`) or on all wallets. Columns: `private_key`, `address`, `balances` and the optional `network`, `label`, `profile`, `value_usd`; the header names are a machine format and are not translated. The `balances` cell is one quoted multi-line cell: a network name on its own line, then one `TOKEN amount` line per token (floats with a dot, no grouping); an EVM wallet lists several networks (demo: Ethereum, BSC, Arbitrum, Optimism, Base), other wallets their own network. `T.csv` and `T.networkBalances` in `txdata.js` build it (unit test `tools/p2/csv.test.mjs`); the preview in the dialog shows the header and two sample rows. The private key column is off by default; ticking it reveals a warning and a typed word, and Export stays disabled until the master password and the word are filled. The interface never sees a key (the preview shows a placeholder), the core writes the file. States: `export`, `export-keys`, `export-keys-ready`, `export-done`, `export-done-keys`. A dialog that can be taller than the window (`tall: true` in `u.dialog`) scrolls inside itself and keeps its buttons in view.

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
